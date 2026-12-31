// How a bucket's name and a transaction's text are shown. A bucket is named after its statement
// text, which banks print in capitals, so it is shown in ordinary case. Some banks also put the
// merchant's name in the text twice, so the second copy is left out. Display only: the stored
// text and names, search and sorting don't use this.

/** @import {Bucket, Transaction} from './types.js' */
import { normalise } from './normalise.js';
import { cmp } from './order.js';

/** @typedef {{displayName: string, ownName?: true, keys: string[], exampleRawTexts: string[]}} Named the parts of a Bucket used here */
/** @typedef {{keepCapitals: string[], repeatedNameColumn: number, repeatedNameMaxLength: number}} ShowTuning the values used from src/tuning.js */

/**
 * Statement text without a second copy of the name, such as "EXAMPLE BAKERY, Leeds" for
 * "EXAMPLE BAKERY        Example Bakery, Leeds". Capitals and spacing may differ, and the copy may
 * be cut short. What follows the copy stays, up to a tab: after that comes a cut-off foreign
 * amount. Text with no such copy is returned unchanged, and so is text whose copies are spaced so
 * differently that a search for the result would miss it.
 * The copy must start after `repeatedNameColumn` characters, so a name that repeats itself ("BORA
 * BORA") is safe. Text over `repeatedNameMaxLength` is returned unchanged: the search takes far
 * longer as text grows, and an imported file can hold text of any length.
 * @param {string} rawText
 * @param {{repeatedNameColumn: number, repeatedNameMaxLength: number}} tuning
 * @returns {string}
 */
export function withoutRepeat(rawText, { repeatedNameColumn, repeatedNameMaxLength }) {
  if (rawText.length > repeatedNameMaxLength) return rawText;
  for (const { index } of rawText.matchAll(/(?<=\s)\S/g)) {
    if (index < repeatedNameColumn) continue;
    const first = rawText.slice(0, index).trimEnd();
    let i = 0;
    let j = index;
    let same = 0; // characters matched, ignoring capitals and spacing
    while (i < first.length) {
      while (/\s/.test(first[i])) i++;
      while (/\s/.test(rawText[j] ?? '')) j++;
      if (j >= rawText.length) break;
      if (first[i].toUpperCase() !== rawText[j].toUpperCase()) { same = 0; break; }
      i++; j++; same++;
    }
    if (same === 0) continue;
    if (i >= first.length) {
      if (/[\p{L}\p{N}]/u.test(rawText[j] ?? '')) continue; // the start of a longer word
      const once = (first + rawText.slice(j).split('\t')[0]).replace(/[,\s]+$/, '');
      // Search looks in the stored text, so what is shown must be found there.
      return rawText.toUpperCase().includes(once.toUpperCase()) ? once : rawText;
    }
    // A cut-off copy. A much shorter match is only a word that happens to start the same.
    if (same * 2 >= first.replace(/\s/g, '').length) return first;
  }
  return rawText;
}

/**
 * Whether a bucket's name is statement text, not one the user typed: it is one of the bucket's
 * keys, or what one of its examples normalises to. A bucket split out by description can lack the
 * key, because another bucket holds it. `ownName` marks a typed name that is also statement text.
 * @param {Named} bucket
 * @param {(rawText: string) => string} [normaliseWith] the normaliser the name was made with
 * @returns {boolean}
 */
export function isStatementName({ displayName, ownName, keys, exampleRawTexts }, normaliseWith = normalise) {
  if (ownName) return false;
  return keys.includes(displayName) || exampleRawTexts.some((raw) => normaliseWith(raw) === displayName);
}

/**
 * A bucket's name without a repeat, still in capitals. A stored name has lost the spacing that
 * shows the repeat, so this works from the example text it came from.
 * @param {Named} bucket
 * @param {ShowTuning} tuning
 * @returns {string}
 */
function plainName(bucket, tuning) {
  const { displayName, exampleRawTexts } = bucket;
  if (!isStatementName(bucket)) return displayName;
  // Longer examples are skipped: withoutRepeat leaves them whole, and normalising them can be slow.
  const example = exampleRawTexts.find((raw) => raw.length <= tuning.repeatedNameMaxLength && normalise(raw) === displayName);
  if (example === undefined) return displayName;
  const once = withoutRepeat(example, tuning);
  if (once === example) return displayName;
  const name = normalise(once);
  // The normaliser drops words with long numbers, which can leave nothing without the copy.
  return name === normalise('') ? displayName : name;
}

/**
 * The name to show. Only a name that is statement text changes (see isStatementName), so one the
 * user typed stays as typed. A word stays in capitals when it has a digit, has no vowel (initials,
 * such as HMRC) or is in `keepCapitals`.
 * @param {Named} bucket
 * @param {ShowTuning} tuning
 * @returns {string}
 */
export function shownName(bucket, tuning) {
  if (!isStatementName(bucket)) return bucket.displayName;
  return plainName(bucket, tuning).split(' ').map((word) => {
    const plain = word.normalize('NFD').replace(/\p{M}/gu, '');
    if (/\d/.test(word) || tuning.keepCapitals.includes(word) || !/[AEIOUY]/i.test(plain)) return word;
    return word.toLowerCase().replace(/\p{L}/u, (letter) => letter.toUpperCase());
  }).join(' ');
}

const plain = (/** @type {string} */ s) => s.trim().replace(/\s+/g, ' ').toUpperCase();

/**
 * Whether a statement's text says no more than the bucket's name, leaving out any repeat. Only
 * capitals and extra spaces may differ.
 * @param {string} rawText
 * @param {Named} bucket
 * @param {ShowTuning} tuning
 * @returns {boolean}
 */
export const isBucketName = (rawText, bucket, tuning) =>
  plain(withoutRepeat(rawText, tuning)) === plain(plainName(bucket, tuning));

/**
 * A transaction's text to show in a list. Text that is only its bucket's name is shown as the
 * name is, so the two don't read as a repeat. Anything else stays as the bank wrote it, without a
 * second copy of the name.
 * @param {string} rawText
 * @param {Named|undefined} bucket the transaction's bucket
 * @param {ShowTuning} tuning
 * @returns {string}
 */
export function shownText(rawText, bucket, tuning) {
  return bucket && isBucketName(rawText, bucket, tuning) ? shownName(bucket, tuning)
    : withoutRepeat(rawText, tuning);
}

/**
 * Up to three of a bucket's transactions to show as examples, newest first. Ones whose shown text
 * differs are preferred, then the newest others fill any space. Text that is only the bucket's name
 * counts as one shown text.
 * @param {Transaction[]} txns the bucket's transactions
 * @param {Bucket} bucket
 * @param {ShowTuning} tuning
 * @returns {Transaction[]}
 */
export function exampleTransactions(txns, bucket, tuning) {
  const newest = [...txns].sort((a, b) => cmp(b.date, a.date));
  /** @type {Set<string>} */
  const seen = new Set();
  /** @type {Set<Transaction>} */
  const picked = new Set();
  for (const t of newest) {
    if (picked.size === 3) break;
    const text = shownText(t.rawText, bucket, tuning);
    if (seen.has(text)) continue;
    seen.add(text);
    picked.add(t);
  }
  for (const t of newest) {
    if (picked.size === 3) break;
    picked.add(t);
  }
  return newest.filter((t) => picked.has(t));
}
