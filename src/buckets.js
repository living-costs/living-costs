/** @import {State, Changes, Transaction, Bucket, Account} from './types.js' */
/** @import {ShowTuning} from './bucket-name.js' */
import { normalise } from './normalise.js';
import { routeByRule, byDate, addExample } from './rules.js';
import { periodKey } from './dates.js';
import { shownName } from './bucket-name.js';
import { cmp } from './order.js';

/**
 * One normalised statement text in a bucket, with its transactions there and up to 5 raw examples.
 * @typedef {{key: string, count: number, exampleRawTexts: string[]}} Description
 */

/**
 * @param {State} state
 * @param {Omit<Transaction,'bucketId'|'flaggedRuleId'>[]} incoming
 * @returns {Changes}
 */
export function assignBuckets(state, incoming) {
  /** @type {Map<string, string>} */
  const byKey = new Map();
  /** @type {Map<string, Bucket>} */
  const work = new Map();
  for (const b of state.buckets) {
    work.set(b.id, { ...b, exampleRawTexts: [...b.exampleRawTexts] });
    for (const k of b.keys) byKey.set(k, b.id);
  }
  /** @type {Set<string>} */
  const changedBuckets = new Set();
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const rule of state.rules) {
    for (const t of state.transactions) {
      if (t.bucketId !== rule.bucketId || t.amountMinor !== rule.amountMinor) continue;
      if (normalise(t.rawText, t.rawType) !== rule.pattern) continue;
      const ck = `${rule.id}|${periodKey(t.date, rule.expected.period)}`;
      counts.set(ck, (counts.get(ck) ?? 0) + 1);
    }
  }
  /** @type {Transaction[]} */
  const out = [];
  for (const t of byDate(incoming)) {
    const key = normalise(t.rawText, t.rawType);
    let sourceId = byKey.get(key);
    if (!sourceId) {
      sourceId = crypto.randomUUID();
      work.set(sourceId, { id: sourceId, keys: [key], displayName: key, exampleRawTexts: [] });
      byKey.set(key, sourceId);
      changedBuckets.add(sourceId);
    }
    let target = sourceId;
    /** @type {string|undefined} */
    let flaggedRuleId;
    const rule = state.rules.find((r) => r.pattern === key && r.amountMinor === t.amountMinor);
    if (rule) {
      const decision = state.overrides.get(t.fingerprint)?.flagDecision;
      if (decision === 'rule') {
        const ck = `${rule.id}|${periodKey(t.date, rule.expected.period)}`;
        counts.set(ck, (counts.get(ck) ?? 0) + 1);
        target = rule.bucketId;
      } else if (decision === 'source') {
        target = sourceId;
      } else {
        const verdict = routeByRule(rule, t, counts);
        if (verdict === 'rule') target = rule.bucketId;
        else if (verdict === 'flag') flaggedRuleId = rule.id;
      }
    }
    const tb = work.get(target);
    if (tb && addExample(tb, t.rawText)) changedBuckets.add(target);
    if (tb?.stoppedAfter && t.date > tb.stoppedAfter && isCharge(state, tb, t.amountMinor)) {
      delete tb.stoppedAfter;
      changedBuckets.add(target);
    }
    /** @type {Transaction} */
    const txn = { ...t, bucketId: target };
    if (flaggedRuleId) txn.flaggedRuleId = flaggedRuleId;
    out.push(txn);
  }
  /** @type {Changes} */
  const changes = { put: { transactions: out } };
  if (changedBuckets.size && changes.put) changes.put.buckets = [...changedBuckets].map((id) => /** @type {Bucket} */ (work.get(id)));
  return changes;
}

/**
 * Texts with one the name comes from first, so it isn't lost when examples are capped. Without it,
 * a name the bank repeats would show twice (see plainName in bucket-name.js).
 * @param {string[]} texts
 * @param {string} displayName
 * @returns {string[]}
 */
function nameFirst(texts, displayName) {
  const source = texts.find((raw) => normalise(raw) === displayName);
  return source === undefined ? texts : [source, ...texts.filter((raw) => raw !== source)];
}

/**
 * @param {State} state
 * @param {string} survivorId
 * @param {string[]} mergedIds
 * @param {{displayName:string,categoryId?:string}} opts
 * @returns {Changes}
 */
export function mergeBuckets(state, survivorId, mergedIds, { displayName, categoryId }) {
  const survivor = state.buckets.find((b) => b.id === survivorId);
  if (!survivor) throw new Error(`Unknown bucket ${survivorId}`);
  const merged = new Set(mergedIds);
  const keys = [...survivor.keys];
  const examples = [...survivor.exampleRawTexts];
  for (const id of mergedIds) {
    const b = state.buckets.find((x) => x.id === id);
    if (!b) continue;
    for (const k of b.keys) if (!keys.includes(k)) keys.push(k);
    for (const e of b.exampleRawTexts) if (!examples.includes(e)) examples.push(e);
  }
  /** @type {Bucket} */
  const next = { id: survivor.id, keys, displayName, exampleRawTexts: nameFirst(examples, displayName).slice(0, 5) };
  if (categoryId !== undefined) next.categoryId = categoryId;
  const group = [survivor, ...mergedIds.filter((id) => id !== survivorId).map((id) => state.buckets.find((x) => x.id === id))];
  if (group.every((b) => b?.stoppedAfter)) {
    next.stoppedAfter = group.reduce((m, b) => (/** @type {string} */ (b?.stoppedAfter) > m ? /** @type {string} */ (b?.stoppedAfter) : m), '');
  }
  const transactions = state.transactions.filter((t) => merged.has(t.bucketId)).map((t) => ({ ...t, bucketId: survivorId }));
  const rules = state.rules.filter((r) => merged.has(r.bucketId)).map((r) => ({ ...r, bucketId: survivorId }));
  /** @type {Account[]} */
  const accounts = state.accounts.filter((a) => a.repaymentBucketIds.some((id) => merged.has(id))).map((a) => ({
    ...a,
    repaymentBucketIds: [...new Set(a.repaymentBucketIds.map((id) => (merged.has(id) ? survivorId : id)))],
  }));
  /** @type {Changes} */
  const changes = { put: { buckets: [next] }, del: { buckets: mergedIds.filter((id) => id !== survivorId) } };
  if (changes.put) {
    if (transactions.length) changes.put.transactions = transactions;
    if (rules.length) changes.put.rules = rules;
    if (accounts.length) changes.put.accounts = accounts;
  }
  return changes;
}

/** @param {Transaction} t */
const keyOf = (t) => normalise(t.rawText, t.rawType);

/**
 * Up to 5 raw examples for a bucket holding these transactions: one its name comes from, then the
 * oldest.
 * @param {Transaction[]} txns
 * @param {string} displayName
 * @returns {string[]}
 */
const examplesOf = (txns, displayName) =>
  nameFirst([...new Set(byDate(txns).map((t) => t.rawText))], displayName).slice(0, 5);

/**
 * The descriptions in a bucket, most transactions first. They come from its keys, the amount rules
 * that point to it, and its transactions. A key can belong to another bucket, when an amount rule
 * or a normaliser change put the transactions here.
 * @param {State} state
 * @param {string} bucketId
 * @returns {Description[]}
 */
export function bucketDescriptions(state, bucketId) {
  const bucket = state.buckets.find((b) => b.id === bucketId);
  if (!bucket) throw new Error(`Unknown bucket ${bucketId}`);
  /** @type {Map<string, Transaction[]>} */
  const byKey = new Map(bucket.keys.map((k) => [k, []]));
  for (const r of state.rules) if (r.bucketId === bucketId && !byKey.has(r.pattern)) byKey.set(r.pattern, []);
  for (const t of state.transactions) {
    if (t.bucketId !== bucketId) continue;
    const key = keyOf(t);
    const list = byKey.get(key);
    if (list) list.push(t); else byKey.set(key, [t]);
  }
  return [...byKey].map(([key, txns]) => ({ key, count: txns.length, exampleRawTexts: examplesOf(txns, key) }))
    .sort((a, b) => b.count - a.count || cmp(a.key, b.key));
}

/**
 * Move some of a bucket's descriptions to one new bucket: their transactions, the keys this bucket
 * owns, and its amount rules for them. Both keep the category and any Stopped mark. The new bucket
 * is named after its largest description, and so is the original if its own name moved.
 * @param {State} state
 * @param {string} bucketId
 * @param {string[]} keys at least one of the bucket's descriptions, and not all
 * @returns {{changes: Changes, newBucketId: string}}
 */
export function splitBucket(state, bucketId, keys) {
  const bucket = state.buckets.find((b) => b.id === bucketId);
  if (!bucket) throw new Error(`Unknown bucket ${bucketId}`);
  const moving = new Set(keys);
  const descriptions = bucketDescriptions(state, bucketId);
  const goes = descriptions.filter((d) => moving.has(d.key));
  const stays = descriptions.filter((d) => !moving.has(d.key));
  if (goes.length === 0 || stays.length === 0 || goes.length !== moving.size) throw new Error('Split some of the descriptions, not all');

  const newBucketId = crypto.randomUUID();
  const txns = state.transactions.filter((t) => t.bucketId === bucketId);
  const transactions = txns.filter((t) => moving.has(keyOf(t))).map((t) => ({ ...t, bucketId: newBucketId }));
  const rules = state.rules.filter((r) => r.bucketId === bucketId && moving.has(r.pattern)).map((r) => ({ ...r, bucketId: newBucketId }));
  const keptName = moving.has(bucket.displayName) ? stays[0].key : bucket.displayName;
  /** @type {Bucket} */
  const kept = {
    ...bucket,
    keys: bucket.keys.filter((k) => !moving.has(k)),
    displayName: keptName,
    exampleRawTexts: examplesOf(txns.filter((t) => !moving.has(keyOf(t))), keptName),
  };
  /** @type {Bucket} */
  const made = {
    ...bucket,
    id: newBucketId,
    keys: bucket.keys.filter((k) => moving.has(k)),
    displayName: goes[0].key,
    exampleRawTexts: examplesOf(transactions, goes[0].key),
  };
  return {
    newBucketId,
    changes: {
      put: {
        buckets: [kept, made],
        ...(transactions.length ? { transactions } : {}),
        ...(rules.length ? { rules } : {}),
      },
    },
  };
}

/**
 * Rename a bucket. Null means the name is the one already shown, so there is nothing to store. The
 * bank's own text is refused when it would be shown in other capitals (see shownName), since the
 * rename would seem to do nothing.
 * @param {State} state
 * @param {string} bucketId
 * @param {string} name
 * @param {ShowTuning} tuning
 * @returns {Changes|{error: string}|null}
 */
export function renameBucket(state, bucketId, name, tuning) {
  const bucket = state.buckets.find((b) => b.id === bucketId);
  if (!bucket) throw new Error(`Unknown bucket ${bucketId}`);
  const displayName = name.trim();
  if (!displayName) return { error: 'Enter a bucket name.' };
  if (displayName === shownName(bucket, tuning)) return null;
  const next = { ...bucket, displayName };
  const shown = shownName(next, tuning);
  if (shown !== displayName) return { error: `That is the bank's own text, so it would still show as ${shown}. Try a different name.` };
  return { put: { buckets: [next] } };
}

/**
 * @param {State} state
 * @param {string} bucketId
 * @param {string|undefined} categoryId
 * @returns {Changes}
 */
export function setBucketCategory(state, bucketId, categoryId) {
  const b = state.buckets.find((x) => x.id === bucketId);
  if (!b) throw new Error(`Unknown bucket ${bucketId}`);
  const { categoryId: _old, ...rest } = b;
  return { put: { buckets: [categoryId === undefined ? rest : { ...rest, categoryId }] } };
}

/**
 * @param {State} state
 * @param {string} bucketId
 * @param {string|undefined} stoppedAfter undefined removes the mark
 * @returns {Changes}
 */
export function setBucketStopped(state, bucketId, stoppedAfter) {
  const b = state.buckets.find((x) => x.id === bucketId);
  if (!b) throw new Error(`Unknown bucket ${bucketId}`);
  const { stoppedAfter: _old, ...rest } = b;
  return { put: { buckets: [stoppedAfter === undefined ? rest : { ...rest, stoppedAfter }] } };
}

/**
 * Whether an amount is a charge for this bucket: money in for an income or contribution bucket,
 * money out for any other. A refund is not a charge.
 * @param {State} state
 * @param {Bucket} bucket
 * @param {number} amountMinor
 * @returns {boolean}
 */
export function isCharge(state, bucket, amountMinor) {
  const kind = state.categories.find((c) => c.id === bucket.categoryId)?.kind;
  return kind === 'income' || kind === 'contribution' ? amountMinor > 0 : amountMinor < 0;
}

/**
 * The date of a bucket's latest charge among all its transactions, in any month or account.
 * @param {State} state
 * @param {string} bucketId
 * @returns {string|undefined}
 */
export function stoppedDateFor(state, bucketId) {
  const bucket = state.buckets.find((b) => b.id === bucketId);
  if (!bucket) return undefined;
  /** @type {string|undefined} */
  let latest;
  for (const t of state.transactions) {
    if (t.bucketId === bucketId && isCharge(state, bucket, t.amountMinor) && (latest === undefined || t.date > latest)) latest = t.date;
  }
  return latest;
}

/**
 * Buckets that were marked Stopped and no longer are after these changes.
 * @param {State} state
 * @param {Changes} changes
 * @returns {Bucket[]}
 */
export function resumedBuckets(state, changes) {
  return /** @type {Bucket[]} */ (changes.put?.buckets ?? []).filter((b) => !b.stoppedAfter && state.buckets.some((x) => x.id === b.id && x.stoppedAfter));
}
