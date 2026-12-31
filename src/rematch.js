// Rematching after a normaliser change: bucket keys, rule patterns and the bucket names that are
// statement text are re-derived with the new normaliser, while no transaction changes bucket. Several
// buckets can end up with the same name, for the user to merge. Pure: the input is never mutated.
//
// A key that several buckets would now have goes to the one with the most transactions. Ties are
// common, between buckets of one purchase each, and the result is stored for good. So a tie goes to
// a bucket with a category, whose choice new purchases then follow, then to the lowest ID. Never to
// the first in the list: stored data and backups can list the same buckets in different orders.
//
// Four cases need care:
//   - A key, pattern or name with no text left to derive it from is normalised itself only if the two
//     normalisers differ on it. Normalising a key again can change it even when they agree, and an
//     upgrade must not change data that the new normaliser treats as the old one did.
//   - A bucket that loses its key to a bigger one is known to have a statement name only by its
//     examples. If none gives the name, one of its transactions' texts is added, or the name would
//     be shown in capitals, as if the user had typed it.
//   - An amount rule can put every transaction under a bucket's name in another bucket. The name then
//     follows those, as the key does, or it would stop matching the key.
//   - A name typed before names were marked as typed can equal the new statement text, though it
//     wasn't the old one. It is marked now, or it would be taken for an automatic name.

/** @import {BackupData} from './backup.js' */
/** @import {Normaliser} from './migrate.js' */
/** @import {Bucket} from './types.js' */
import { isStatementName } from './bucket-name.js';
import { cmp } from './order.js';

/**
 * @param {BackupData} data a validated backup
 * @param {Normaliser} oldN the normaliser the data was keyed with
 * @param {Normaliser} newN
 * @returns {BackupData}
 */
export function rematch(data, oldN, newN) {
  // For a key, pattern or name with no text left to derive it from.
  const carry = (/** @type {string} */ s) => (oldN(s) === newN(s) ? s : newN(s));

  /** @type {Map<string, Map<string, number>>} old key -> new key -> transactions */
  const targets = new Map();
  /** @param {string} oldKey @param {string} newKey @param {number} n */
  const add = (oldKey, newKey, n) => {
    let m = targets.get(oldKey);
    if (!m) targets.set(oldKey, (m = new Map()));
    m.set(newKey, (m.get(newKey) ?? 0) + n);
  };
  for (const t of data.transactions) add(oldN(t.rawText, t.rawType), newN(t.rawText, t.rawType), 1);
  for (const b of data.buckets) for (const raw of b.exampleRawTexts) add(oldN(raw), newN(raw), 0);

  /** @type {Map<string, Map<number, number>>} new key -> bucket index -> transactions */
  const claims = new Map();
  /** @type {string[][]} each bucket's claimed new keys, in first-claimed order */
  const claimed = data.buckets.map(() => []);
  data.buckets.forEach((b, i) => {
    /** @param {string} newKey @param {number} n */
    const claim = (newKey, n) => {
      let m = claims.get(newKey);
      if (!m) claims.set(newKey, (m = new Map()));
      if (!m.has(i)) claimed[i].push(newKey);
      m.set(i, (m.get(i) ?? 0) + n);
    };
    for (const k of b.keys) {
      const ts = targets.get(k);
      if (!ts || ts.size === 0) claim(carry(k), 0);
      else for (const [nk, n] of ts) claim(nk, n);
    }
  });

  const categoryIds = new Set(data.categories.map((c) => c.id));
  const categorised = (/** @type {Bucket} */ b) => b.categoryId !== undefined && categoryIds.has(b.categoryId);
  /** Whether bucket a wins a tie with bucket b. @param {Bucket} a @param {Bucket} b */
  const winsTie = (a, b) => (categorised(a) === categorised(b) ? cmp(a.id, b.id) < 0 : categorised(a));

  // The bucket with the most transactions wins a shared key.
  /** @type {Map<string, number>} */
  const winner = new Map();
  for (const [nk, m] of claims) {
    let best = -1;
    let bestCount = -1;
    for (const [i, n] of m) {
      if (n > bestCount || (n === bestCount && winsTie(data.buckets[i], data.buckets[best]))) { best = i; bestCount = n; }
    }
    winner.set(nk, best);
  }

  /** @type {Map<string, BackupData['transactions']>} bucket ID -> its transactions */
  const own = new Map();
  for (const t of data.transactions) {
    const list = own.get(t.bucketId);
    if (list) list.push(t); else own.set(t.bucketId, [t]);
  }

  /**
   * The bucket with its new keys, and its name if that is statement text: the new key most of its
   * own transactions under the old name have, the first found on a tie.
   * @param {Bucket} b
   * @param {string[]} keys
   * @returns {Bucket}
   */
  const renamed = (b, keys) => {
    if (!isStatementName(b, oldN)) {
      const kept = { ...b, keys };
      if (isStatementName(kept, newN)) kept.ownName = true;
      return kept;
    }
    const named = (own.get(b.id) ?? []).filter((t) => oldN(t.rawText, t.rawType) === b.displayName);
    /** @type {Map<string, number>} */
    const counts = new Map();
    for (const t of named) {
      const nk = newN(t.rawText, t.rawType);
      counts.set(nk, (counts.get(nk) ?? 0) + 1);
    }
    const example = b.exampleRawTexts.find((raw) => oldN(raw) === b.displayName);
    // With neither, an amount rule may have put every transaction under the name in another bucket.
    const elsewhere = [...(targets.get(b.displayName) ?? [])].sort((x, y) => y[1] - x[1])[0]?.[0];
    let displayName = example === undefined ? elsewhere ?? carry(b.displayName) : newN(example);
    let top = 0;
    for (const [nk, n] of counts) if (n > top) { displayName = nk; top = n; }

    const next = { ...b, keys, displayName };
    if (isStatementName(next, newN)) return next;
    // Another bucket took the key, and no example gives the name, so it would pass for a typed one.
    const source = named.find((t) => newN(t.rawText) === displayName);
    if (source) next.exampleRawTexts = [source.rawText, ...b.exampleRawTexts].slice(0, 5);
    return next;
  };
  const buckets = data.buckets.map((b, i) => renamed(b, claimed[i].filter((nk) => winner.get(nk) === i)));

  const rules = data.rules.map((r) => {
    const ts = targets.get(r.pattern);
    if (!ts || ts.size === 0) return { ...r, pattern: carry(r.pattern) };
    const candidates = [...ts.keys()];
    if (candidates.length === 1) return { ...r, pattern: candidates[0] };
    /** @type {Map<string, number>} */
    const counts = new Map();
    // Only the transactions this rule routes: in its bucket, at its amount, under its old key.
    for (const t of data.transactions) {
      if (t.bucketId !== r.bucketId || t.amountMinor !== r.amountMinor) continue;
      if (oldN(t.rawText, t.rawType) !== r.pattern) continue;
      const nk = newN(t.rawText, t.rawType);
      if (ts.has(nk)) counts.set(nk, (counts.get(nk) ?? 0) + 1);
    }
    let pattern = candidates[0];
    let top = 0;
    for (const nk of candidates) {
      const n = counts.get(nk) ?? 0;
      if (n > top) { pattern = nk; top = n; }
    }
    return { ...r, pattern };
  });

  return { ...data, buckets, rules };
}
