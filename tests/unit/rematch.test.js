import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rematch } from '../../src/rematch.js';
import { normalise } from '../../src/normalise.js';
import { normalise as normaliseV1 } from '../../src/normalise-v1.js';
import { shownName } from '../../src/bucket-name.js';
import tuning from '../../src/tuning.js';
import { buildBackup, validateBackup } from '../../src/backup.js';
import { fixtureState } from './helpers/fixture-state.js';
import { NOW } from './pipeline.js';

/** @param {string} id @param {string} rawText @param {string} bucketId @param {number} [amountMinor] */
const tx = (id, rawText, bucketId, amountMinor = -100) => ({
  id, fingerprint: `f${id}`, accountId: 'a1', batchId: 'k1', date: '2026-10-02', amountMinor,
  currency: 'GBP', rawText, bucketId,
});
/** @param {string} id @param {string[]} keys @param {string[]} [examples] */
const bucket = (id, keys, examples = []) => ({ id, keys, displayName: id, exampleRawTexts: examples });

/** @param {any} over @returns {any} */
const data = (over) => ({
  schemaVersion: 2, exportedAt: '2026-11-04T10:00:00.000Z', accounts: [], buckets: [], rules: [], categories: [],
  overrides: [], transferPairs: [], offeredDefaultIds: [], batches: [], transactions: [], ...over,
});

// Old normaliser: the text as is.
const oldN = (/** @type {string} */ s) => s;

test('a split key: the bucket gains both new keys', () => {
  const d = data({
    buckets: [bucket('b1', ['SHOP'])],
    transactions: [tx('1', 'SHOP', 'b1'), tx('2', 'SHOP', 'b1'), { ...tx('3', 'SHOP', 'b1'), rawType: 'X' }],
  });
  const r = rematch(d, (s) => s, (s, t) => (t ? `${s} ${t}` : s));
  assert.deepEqual(r.buckets[0].keys, ['SHOP', 'SHOP X']);
});

test('a merged key goes to the bucket with more transactions; the other keeps its transactions', () => {
  const d = data({
    buckets: [bucket('b1', ['X1']), bucket('b2', ['X2'])],
    transactions: [tx('1', 'X1', 'b1'), tx('2', 'X2', 'b2'), tx('3', 'X2', 'b2')],
  });
  const r = rematch(d, oldN, () => 'X');
  assert.deepEqual(r.buckets.map((b) => b.keys), [[], ['X']]);
  assert.deepEqual(r.transactions, d.transactions);
});

/** Each key's owner after rematching to one shared key, whichever order the buckets are in. */
const ownerOfX = (/** @type {any} */ over) => [false, true].map((reversed) => {
  const d = data(over);
  if (reversed) d.buckets.reverse();
  return rematch(d, oldN, () => 'X').buckets.filter((b) => b.keys.includes('X')).map((b) => b.id);
});
const oneEach = [tx('1', 'X1', 'b1'), tx('2', 'X2', 'b2')];

test('a tie goes to the lowest ID, in any order', () => {
  assert.deepEqual(ownerOfX({ buckets: [bucket('b1', ['X1']), bucket('b2', ['X2'])], transactions: oneEach }), [['b1'], ['b1']]);
  // Plain string order, not number or alphabetical order.
  assert.deepEqual(ownerOfX({
    buckets: [bucket('a9', ['X1']), bucket('a10', ['X2']), bucket('B1', ['X3'])],
  }), [['B1'], ['B1']]);
});

test('a categorised bucket wins a tie, in any order, but not against more transactions', () => {
  const buckets = [bucket('b1', ['X1']), { ...bucket('b2', ['X2']), categoryId: 'c1' }];
  const categories = [{ id: 'c1' }];
  assert.deepEqual(ownerOfX({ buckets, categories, transactions: oneEach }), [['b2'], ['b2']]);
  assert.deepEqual(ownerOfX({ buckets, categories: [], transactions: oneEach }), [['b1'], ['b1']], 'a category that is gone');
  assert.deepEqual(ownerOfX({ buckets, categories, transactions: [...oneEach, tx('3', 'X1', 'b1')] }), [['b1'], ['b1']]);
});

test('the order of the buckets decides no key', () => {
  const texts = ['EXAMPLE SHOP', 'SAMPLE CAFE', 'MADE UP BAR'];
  const made = texts.flatMap((name, n) => [1, 2, 3, 4].map((i) => ({ id: `${(i * 7 + n) % 5}-${n}${i}`, raw: `${name}\t${i}.00 US` })));
  const d = data({
    categories: [{ id: 'c1' }],
    buckets: made.map(({ id, raw }, i) => ({ ...bucket(id, [normaliseV1(raw)], [raw]), ...(i % 4 > 1 ? { categoryId: 'c1' } : {}) })),
    transactions: made.map(({ id, raw }, i) => tx(`t${i}`, raw, id)),
  });
  const owners = (/** @type {any} */ x) => rematch(x, normaliseV1, normalise).buckets
    .flatMap((b) => b.keys.map((k) => [k, b.id])).sort();
  const forward = owners(d);
  assert.deepEqual(forward.map(([k]) => k), [...texts].sort());
  assert.deepEqual(owners({ ...d, buckets: [...d.buckets].reverse() }), forward);
});

test('a rule pattern follows its key; the source bucket gains it and the rule bucket stays keyless', () => {
  const d = data({
    buckets: [bucket('b1', ['PAYPAL PAYMENT']), bucket('b2', [])],
    rules: [{ id: 'r1', pattern: 'PAYPAL PAYMENT', matchType: 'keyAmount', amountMinor: -500, bucketId: 'b2' }],
    transactions: [tx('1', 'PAYPAL PAYMENT', 'b1', -200), tx('2', 'PAYPAL PAYMENT', 'b2', -500)],
  });
  const r = rematch(d, oldN, () => 'PAYPAL');
  assert.deepEqual(r.buckets.map((b) => b.keys), [['PAYPAL'], []]);
  assert.equal(r.rules[0].pattern, 'PAYPAL');
});

test('a rule pattern with several new keys takes the most common at the rule amount', () => {
  const n = (/** @type {string} */ s) => s.split(' ')[1];
  const d = data({
    buckets: [bucket('b1', ['P']), bucket('b2', [])],
    rules: [{ id: 'r1', pattern: 'P', matchType: 'keyAmount', amountMinor: -500, bucketId: 'b2' }],
    transactions: [tx('1', 'P A', 'b1', -200), tx('2', 'P A', 'b1', -200), tx('3', 'P B', 'b2', -500)],
  });
  const r = rematch(d, () => 'P', n);
  assert.equal(r.rules[0].pattern, 'B');
  assert.deepEqual(r.buckets[0].keys, ['A', 'B']);
});

test('a rule pattern counts only the transactions it routes, not others in the rule bucket', () => {
  const first = (/** @type {string} */ s) => s.split(' ')[0];
  const second = (/** @type {string} */ s) => s.split(' ')[1];
  const d = data({
    buckets: [bucket('b1', ['P']), bucket('b2', ['Q'])],
    rules: [{ id: 'r1', pattern: 'P', matchType: 'keyAmount', amountMinor: -500, bucketId: 'b2' }],
    transactions: [
      tx('1', 'P A', 'b1', -200), tx('2', 'P B', 'b2', -500),
      // Same bucket and amount, but under the bucket's other old key Q: not routed by the rule.
      tx('3', 'Q A', 'b2', -500), tx('4', 'Q A', 'b2', -500),
    ],
  });
  const r = rematch(d, first, second);
  assert.equal(r.rules[0].pattern, 'B');
});

test('a bucket with only examples gets keys from them', () => {
  const d = data({ buckets: [bucket('b1', ['OLD'], ['Shop One'])] });
  const r = rematch(d, () => 'OLD', (s) => s.toUpperCase());
  assert.deepEqual(r.buckets[0].keys, ['SHOP ONE']);
});

test('a key with no transactions or examples is normalised as text', () => {
  const d = data({
    buckets: [bucket('b1', ['gone'])],
    rules: [{ id: 'r1', pattern: 'rule text', matchType: 'keyAmount', amountMinor: -1, bucketId: 'b1' }],
  });
  const r = rematch(d, oldN, (s) => s.toUpperCase());
  assert.deepEqual(r.buckets[0].keys, ['GONE']);
  assert.equal(r.rules[0].pattern, 'RULE TEXT');
});

test('nothing else changes', () => {
  const d = data({
    accounts: [{ id: 'a1' }], batches: [{ id: 'k1' }], categories: [{ id: 'c1' }], overrides: [{ fingerprint: 'f1' }],
    transferPairs: [{ key: 'k' }], offeredDefaultIds: ['groceries'],
    buckets: [{ ...bucket('b1', ['A'], ['a']), categoryId: 'c1', stoppedAfter: '2026-07-05' }],
    rules: [{ id: 'r1', pattern: 'A', matchType: 'keyAmount', amountMinor: -1, bucketId: 'b1' }],
    transactions: [tx('1', 'a', 'b1')],
  });
  const before = structuredClone(d);
  const r = rematch(d, () => 'A', () => 'Z');
  assert.deepEqual(d, before, 'input not mutated');
  for (const k of ['accounts', 'batches', 'transactions', 'categories', 'overrides', 'transferPairs', 'offeredDefaultIds']) {
    assert.deepEqual(/** @type {any} */ (r)[k], d[k], k);
  }
  assert.deepEqual(r.buckets.map(({ keys, ...rest }) => rest), d.buckets.map((/** @type {any} */ { keys, ...rest }) => rest));
  assert.deepEqual(r.buckets[0].keys, ['Z']);
  assert.deepEqual(r.rules.map(({ pattern, ...rest }) => rest), d.rules.map((/** @type {any} */ { pattern, ...rest }) => rest));
});

// Two buckets that a foreign amount split, as normaliser v1 stored them.
const [US, USD, USD2] = ['EXAMPLE SHOP\t12.50 US', 'EXAMPLE SHOP\t8.00 USD', 'Example Shop\t8.00 USD'];
const foreign = () => data({
  buckets: [
    { ...bucket('b1', ['EXAMPLE SHOP 12.50 US'], [US]), displayName: 'EXAMPLE SHOP 12.50 US' },
    { ...bucket('b2', ['EXAMPLE SHOP 8.00 USD'], [USD]), displayName: 'EXAMPLE SHOP 8.00 USD' },
  ],
  transactions: [tx('1', US, 'b1'), tx('2', USD, 'b2'), tx('3', USD2, 'b2')],
});
const names = (/** @type {any} */ d) => d.buckets.map((/** @type {any} */ b) => b.displayName);

test('a statement name follows its key', () => {
  const d = foreign();
  const r = rematch(d, normaliseV1, normalise);
  assert.deepEqual(names(r), ['EXAMPLE SHOP', 'EXAMPLE SHOP']);
  assert.deepEqual(r.buckets.map((b) => b.keys), [[], ['EXAMPLE SHOP']]);
  assert.deepEqual(r.transactions, d.transactions);
  assert.deepEqual(r.buckets.map((b) => shownName(b, tuning)), ['Example Shop', 'Example Shop']);
});

test('a typed name stays', () => {
  const d = foreign();
  d.buckets[0].ownName = true;
  d.buckets[1].displayName = 'My shop';
  const r = rematch(d, normaliseV1, normalise);
  assert.deepEqual(names(r), ['EXAMPLE SHOP 12.50 US', 'My shop']);
  assert.deepEqual(r.buckets.map((b) => shownName(b, tuning)), ['EXAMPLE SHOP 12.50 US', 'My shop']);
});

test('a name typed before names were marked is marked when it becomes statement text', () => {
  const d = foreign();
  d.buckets[0].displayName = 'EXAMPLE SHOP'; // typed: the old key was EXAMPLE SHOP 12.50 US
  const r = rematch(d, normaliseV1, normalise);
  assert.deepEqual(r.buckets.map((b) => b.ownName), [true, undefined]);
  assert.deepEqual(r.buckets.map((b) => shownName(b, tuning)), ['EXAMPLE SHOP', 'Example Shop']);
});

test("a statement name takes the new key most of the bucket's own transactions have, or the first on a tie", () => {
  const n = (/** @type {string} */ s) => s.split(' ')[1];
  const named = (/** @type {string[]} */ ...own) => names(rematch(data({
    buckets: [{ ...bucket('b1', ['P'], ['P C']), displayName: 'P' }, bucket('b2', [])],
    // Another bucket's transactions, and ones under another old key, don't count.
    transactions: [...own.map((raw, i) => tx(`o${i}`, raw, 'b1')), ...[1, 2, 3].map((i) => tx(`x${i}`, 'P X', 'b2')),
      ...[1, 2, 3].map((i) => tx(`q${i}`, 'Q Y', 'b1'))],
  }), (s) => s.split(' ')[0], n))[0];
  assert.equal(named('P A', 'P B', 'P B'), 'B');
  assert.equal(named('P A', 'P B'), 'A');
  assert.equal(named(), 'C', 'from an example');
});

test('a statement name with no transactions or examples is normalised as text', () => {
  const d = data({ buckets: [{ ...bucket('b1', ['gone']), displayName: 'gone' }] });
  assert.deepEqual(names(rematch(d, oldN, (s) => s.toUpperCase())), ['GONE']);
});

test('a statement name follows its key when an amount rule took every transaction', () => {
  const d = foreign();
  d.buckets = [{ ...d.buckets[0], exampleRawTexts: [] }, bucket('b2', [], [US])];
  d.transactions = [tx('1', US, 'b2')];
  const [b] = rematch(d, normaliseV1, normalise).buckets;
  assert.deepEqual([b.displayName, b.keys], ['EXAMPLE SHOP', ['EXAMPLE SHOP']]);
});

test('a bucket that loses its key keeps an example its name comes from', () => {
  const others = ['A', 'B', 'C', 'D', 'E'].map((x) => `OTHER ${x}`);
  const d = foreign();
  // Merged when examples were capped without keeping one for the name.
  d.buckets[0].keys.push(...others);
  d.buckets[0].exampleRawTexts = others;
  const [b] = rematch(d, normaliseV1, normalise).buckets;
  assert.deepEqual(b.keys, others);
  assert.deepEqual(b.exampleRawTexts, [US, ...others.slice(0, 4)]);
  assert.equal(shownName(b, tuning), 'Example Shop');
});

test('text the two normalisers agree on keeps its key, even a key that would normalise differently', () => {
  // CARD 1234 PURCHASE SHOP gave this key, and normalising the key itself would strip a prefix.
  const key = 'CARD PURCHASE SHOP';
  assert.equal(normalise(key), 'SHOP');
  const d = data({
    buckets: [{ ...bucket('b1', [key]), displayName: key }, bucket('b2', ['SHOP'])],
    rules: [{ id: 'r1', pattern: key, matchType: 'keyAmount', amountMinor: -1, bucketId: 'b1' }],
  });
  assert.deepEqual(rematch(d, normaliseV1, normalise), d);
});

test('from version 1 of the normaliser, data with no tabs is unchanged', async () => {
  const v = validateBackup(buildBackup(await fixtureState(), NOW));
  const d = /** @type {any} */ (v).data;
  assert.ok(d.transactions.length > 0 && d.transactions.every((/** @type {any} */ t) => !t.rawText.includes('\t')));
  assert.deepEqual(rematch(d, normaliseV1, normalise), d);
});

test('the current normaliser on both sides changes nothing on the fixture data', async () => {
  const s = await fixtureState();
  const v = validateBackup(buildBackup(s, NOW));
  assert.equal(v.ok, true);
  const d = /** @type {any} */ (v).data;
  assert.deepEqual(rematch(d, normalise, normalise), d);
});
