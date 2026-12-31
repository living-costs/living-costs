import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, applyToState, combine } from '../../src/changes.js';
import {
  assignBuckets, mergeBuckets, setBucketCategory, setBucketStopped, stoppedDateFor, resumedBuckets,
  bucketDescriptions, splitBucket, renameBucket,
} from '../../src/buckets.js';
import { typicalMonth } from '../../src/typical.js';
import fullTuning from '../../src/tuning.js';
import { shownName } from '../../src/bucket-name.js';
import { fixtureState } from './helpers/fixture-state.js';

let n = 0;
const txn = (date, amountMinor, rawText, extra = {}) => ({
  id: `t${++n}`, fingerprint: `fp${n}`, accountId: 'a1', batchId: 'b1', date, amountMinor, currency: 'GBP', rawText, ...extra,
});

test('same key shares a bucket; new key makes another; every txn appears once', () => {
  const s = emptyState();
  const incoming = [txn('2026-09-02', -500, 'TESCO STORES 1234'), txn('2026-09-03', -700, 'TESCO STORES 1234'), txn('2026-09-04', -100, 'GREGGS')];
  const c = assignBuckets(s, incoming);
  assert.equal(c.put.transactions.length, 3);
  applyToState(s, c);
  assert.equal(s.buckets.length, 2);
  assert.equal(s.transactions[0].bucketId, s.transactions[1].bucketId);
  assert.notEqual(s.transactions[0].bucketId, s.transactions[2].bucketId);
  assert.equal(s.buckets[0].displayName, s.buckets[0].keys[0]);
  assert.equal(s.buckets[0].categoryId, undefined);
});

test('merged key routes to the survivor on re-import; merge repoints everything', () => {
  const s = emptyState();
  applyToState(s, assignBuckets(s, [txn('2026-09-02', -500, 'AMAZON.CO.UK'), txn('2026-09-03', -700, 'AMZNMKTPLACE')]));
  const [a, b] = s.buckets;
  s.accounts.push({ id: 'a1', name: 'x', currency: 'GBP', kind: 'card', repaymentBucketIds: [a.id, b.id] });
  s.rules.push({ id: 'r1', pattern: 'X', matchType: 'keyAmount', amountMinor: 1, expected: { count: 1, period: 'month' }, bucketId: b.id });
  const before = structuredClone(s.buckets);
  const c = mergeBuckets(s, a.id, [b.id], { displayName: 'Amazon', categoryId: 'c1' });
  assert.deepEqual(s.buckets, before, 'no mutation');
  applyToState(s, c);
  assert.equal(s.buckets.length, 1);
  assert.deepEqual(s.buckets[0].keys, [a.keys[0], b.keys[0]]);
  assert.equal(s.buckets[0].categoryId, 'c1');
  assert.ok(s.transactions.every((t) => t.bucketId === a.id));
  assert.equal(s.rules[0].bucketId, a.id);
  assert.deepEqual(s.accounts[0].repaymentBucketIds, [a.id]);
  const c2 = assignBuckets(s, [txn('2026-10-03', -1, 'AMZNMKTPLACE')]);
  assert.equal(c2.put.transactions[0].bucketId, a.id);
  assert.equal(c2.put.buckets, undefined);
  applyToState(s, mergeBuckets(s, a.id, [], { displayName: 'Amazon' }));
  assert.equal(s.buckets[0].categoryId, undefined, 'omitted categoryId clears');
});

test('setBucketCategory sets and clears', () => {
  const s = emptyState();
  applyToState(s, assignBuckets(s, [txn('2026-09-02', -500, 'GREGGS')]));
  const id = s.buckets[0].id;
  applyToState(s, setBucketCategory(s, id, 'c9'));
  assert.equal(s.buckets[0].categoryId, 'c9');
  applyToState(s, setBucketCategory(s, id, undefined));
  assert.ok(!('categoryId' in s.buckets[0]));
});

test('examples cap at 5 distinct', () => {
  const s = emptyState();
  const rows = [1234, 5678, 9012, 3456, 7890, 1111, 2222].map((d, i) => txn(`2026-09-0${i + 1}`, -1, `TESCO STORES ${d}`));
  applyToState(s, assignBuckets(s, rows));
  assert.equal(s.buckets.length, 1);
  assert.equal(s.buckets[0].exampleRawTexts.length, 5);
  assert.equal(new Set(s.buckets[0].exampleRawTexts).size, 5);
});

test('applyToState: upsert in place, del after put; combine concatenates', () => {
  const s = emptyState();
  applyToState(s, { put: { buckets: [{ id: 'x', keys: [], displayName: 'a', exampleRawTexts: [] }, { id: 'y', keys: [], displayName: 'b', exampleRawTexts: [] }] } });
  applyToState(s, combine({ put: { buckets: [{ id: 'x', keys: [], displayName: 'a2', exampleRawTexts: [] }] } }, { put: { buckets: [{ id: 'x', keys: [], displayName: 'a3', exampleRawTexts: [] }] }, del: { buckets: ['y'] } }));
  assert.deepEqual(s.buckets.map((b) => b.displayName), ['a3']);
  applyToState(s, { put: { overrides: [{ fingerprint: 'f', categoryId: 'c' }], settings: [{ ...s.settings, helpDismissed: true }] } });
  assert.equal(s.overrides.get('f').categoryId, 'c');
  assert.equal(s.settings.helpDismissed, true);
  applyToState(s, { del: { overrides: ['f'] } });
  assert.equal(s.overrides.size, 0);
});

// --- Stopped -------------------------------------------------------------------------------------

function stoppedState(kind = 'spend') {
  const s = emptyState();
  s.categories.push({ id: 'c1', name: 'Cat', kind, position: 0 });
  s.buckets.push({ id: 'g', keys: ['GYM'], displayName: 'Gym', categoryId: 'c1', stoppedAfter: '2026-07-05', exampleRawTexts: ['GYM'] });
  return s;
}

test('setBucketStopped sets and clears', () => {
  const s = stoppedState();
  s.buckets[0] = { id: 'g', keys: ['GYM'], displayName: 'Gym', exampleRawTexts: [] };
  applyToState(s, setBucketStopped(s, 'g', '2026-07-05'));
  assert.equal(s.buckets[0].stoppedAfter, '2026-07-05');
  applyToState(s, setBucketStopped(s, 'g', undefined));
  assert.equal('stoppedAfter' in s.buckets[0], false);
});

test('stoppedDateFor uses the latest charge across accounts, not a later refund or another bucket', () => {
  const s = stoppedState();
  s.transactions.push(
    txn('2026-06-05', -3000, 'GYM', { bucketId: 'g' }),
    txn('2026-07-01', -3000, 'GYM', { bucketId: 'g', accountId: 'a2' }),
    txn('2026-07-20', 500, 'GYM', { bucketId: 'g' }),
    txn('2026-09-01', -100, 'OTHER', { bucketId: 'x' }),
  );
  assert.equal(stoppedDateFor(s, 'g'), '2026-07-01');
  assert.equal(stoppedDateFor(s, 'none'), undefined);
});

test('stoppedDateFor counts a credit as the charge for an income bucket', () => {
  const s = stoppedState('income');
  s.transactions.push(txn('2026-06-05', 250000, 'GYM', { bucketId: 'g' }), txn('2026-06-20', -100, 'GYM', { bucketId: 'g' }));
  assert.equal(stoppedDateFor(s, 'g'), '2026-06-05');
});

test('stoppedDateFor picks a charge in an incomplete month', () => {
  // Statements end mid-September, so September is incomplete and outside the category's months.
  const s = stoppedState();
  s.transactions.push(txn('2026-07-05', -3000, 'GYM', { bucketId: 'g' }), txn('2026-08-05', -3000, 'GYM', { bucketId: 'g' }),
    txn('2026-09-05', -3000, 'GYM', { bucketId: 'g' }));
  assert.equal(stoppedDateFor(s, 'g'), '2026-09-05');
});

test('marking Stopped then re-importing the same charges keeps the mark', () => {
  const s = emptyState();
  s.categories.push({ id: 'c1', name: 'Cat', kind: 'spend', position: 0 });
  const rows = [txn('2026-07-05', -3000, 'GYM'), txn('2026-08-05', -3000, 'GYM'), txn('2026-09-05', -3000, 'GYM')];
  applyToState(s, assignBuckets(s, rows));
  const id = s.buckets[0].id;
  applyToState(s, setBucketCategory(s, id, 'c1'));
  applyToState(s, setBucketStopped(s, id, stoppedDateFor(s, id)));
  assert.equal(s.buckets[0].stoppedAfter, '2026-09-05');
  // Undo the batch, or a settings-only restore, then import the same CSV again.
  s.transactions = [];
  const c = assignBuckets(s, rows.map((t) => ({ ...t })));
  assert.deepEqual(resumedBuckets(s, c), []);
  applyToState(s, c);
  assert.equal(s.buckets[0].stoppedAfter, '2026-09-05');
});

test('merge keeps stoppedAfter only when every merged bucket was stopped', () => {
  const s = stoppedState();
  s.buckets.push({ id: 'h', keys: ['GYM2'], displayName: 'Gym2', stoppedAfter: '2026-08-01', exampleRawTexts: [] });
  s.buckets.push({ id: 'i', keys: ['OTHER'], displayName: 'Other', exampleRawTexts: [] });
  assert.equal(mergeBuckets(s, 'g', ['h'], { displayName: 'G' }).put.buckets[0].stoppedAfter, '2026-08-01');
  assert.equal('stoppedAfter' in mergeBuckets(s, 'g', ['h', 'i'], { displayName: 'G' }).put.buckets[0], false);
});

test('a newer charge on import clears stoppedAfter and is reported', () => {
  const s = stoppedState();
  const c = assignBuckets(s, [txn('2026-08-05', -3000, 'GYM')]);
  assert.equal('stoppedAfter' in c.put.buckets[0], false);
  assert.deepEqual(resumedBuckets(s, c).map((b) => b.id), ['g']);
});

test('an older or same-day charge, or a newer refund, leaves stoppedAfter alone', () => {
  const s = stoppedState();
  const c = assignBuckets(s, [txn('2026-07-05', -3000, 'GYM'), txn('2026-08-10', 500, 'GYM')]);
  assert.equal(c.put.buckets?.find((b) => b.id === 'g')?.stoppedAfter ?? '2026-07-05', '2026-07-05');
  assert.deepEqual(resumedBuckets(s, c), []);
});

test('an income bucket counts a credit as a charge', () => {
  const s = stoppedState('income');
  const c = assignBuckets(s, [txn('2026-08-05', 250000, 'GYM')]);
  assert.deepEqual(resumedBuckets(s, c).map((b) => b.id), ['g']);
});

/** 'CORNER BAKERY' (3 transactions) and 'BAKERY LEEDS' (2), merged under the second one's name. */
function mergedState() {
  const s = emptyState();
  applyToState(s, assignBuckets(s, [
    txn('2026-09-01', -100, 'CORNER BAKERY'), txn('2026-09-02', -200, 'CORNER BAKERY'), txn('2026-09-03', -300, 'CORNER BAKERY'),
    txn('2026-09-04', -400, 'BAKERY LEEDS'), txn('2026-09-05', -500, 'BAKERY LEEDS'),
  ]));
  const [corner, leeds] = s.buckets;
  applyToState(s, mergeBuckets(s, corner.id, [leeds.id], { displayName: 'BAKERY LEEDS', categoryId: 'c1' }));
  return s;
}

/** Split the first bucket and return both sides. */
function split(s, keys) {
  const { id } = s.buckets[0];
  const { changes, newBucketId } = splitBucket(s, id, keys);
  applyToState(s, changes);
  const find = (x) => s.buckets.find((b) => b.id === x);
  return { kept: find(id), made: find(newBucketId), changes };
}

test('descriptions are listed by transactions, including one with none left', () => {
  const s = mergedState();
  s.buckets[0].keys.push('OLD BAKERY');
  assert.deepEqual(bucketDescriptions(s, s.buckets[0].id), [
    { key: 'CORNER BAKERY', count: 3, exampleRawTexts: ['CORNER BAKERY'] },
    { key: 'BAKERY LEEDS', count: 2, exampleRawTexts: ['BAKERY LEEDS'] },
    { key: 'OLD BAKERY', count: 0, exampleRawTexts: [] },
  ]);
});

test('a split moves keys, transactions and examples, and keeps the category', () => {
  const s = mergedState();
  const before = structuredClone(s);
  splitBucket(s, s.buckets[0].id, ['BAKERY LEEDS']);
  assert.deepEqual(s, before, 'no mutation');
  const { kept, made } = split(s, ['BAKERY LEEDS']);
  assert.deepEqual(made, { id: made.id, keys: ['BAKERY LEEDS'], displayName: 'BAKERY LEEDS', categoryId: 'c1', exampleRawTexts: ['BAKERY LEEDS'] });
  // Its name moved away, so it takes the name of its largest remaining description.
  assert.deepEqual(kept, { id: kept.id, keys: ['CORNER BAKERY'], displayName: 'CORNER BAKERY', categoryId: 'c1', exampleRawTexts: ['CORNER BAKERY'] });
  assert.equal(s.buckets.length, 2);
  assert.equal(s.transactions.filter((t) => t.bucketId === made.id).length, 2);
  assert.equal(s.transactions.length, 5);
  const c = assignBuckets(s, [txn('2026-10-01', -1, 'BAKERY LEEDS')]);
  assert.equal(c.put.transactions[0].bucketId, made.id, 'imports follow');
});

test('a typed name stays on the original after a split', () => {
  const s = mergedState();
  s.buckets[0].displayName = 'My bakeries';
  assert.equal(split(s, ['BAKERY LEEDS']).kept.displayName, 'My bakeries');
});

test('several descriptions move to one new bucket, named after the largest', () => {
  const s = mergedState();
  applyToState(s, assignBuckets(s, [txn('2026-09-06', -1, 'OLD BAKERY')]));
  applyToState(s, mergeBuckets(s, s.buckets[0].id, [s.buckets[1].id], { displayName: 'My bakeries' }));
  const { kept, made } = split(s, ['OLD BAKERY', 'BAKERY LEEDS']);
  assert.deepEqual([...made.keys].sort(), ['BAKERY LEEDS', 'OLD BAKERY']);
  assert.equal(made.displayName, 'BAKERY LEEDS');
  assert.deepEqual(kept.keys, ['CORNER BAKERY']);
});

test('a description with no transactions can be split out', () => {
  const s = mergedState();
  s.buckets[0].keys.push('OLD BAKERY');
  const { made, changes } = split(s, ['OLD BAKERY']);
  assert.deepEqual([made.keys, made.exampleRawTexts], [['OLD BAKERY'], []]);
  assert.equal(changes.put.transactions, undefined);
});

test('both sides of a split keep stoppedAfter', () => {
  const s = mergedState();
  s.buckets[0].stoppedAfter = '2026-09-05';
  const { kept, made } = split(s, ['BAKERY LEEDS']);
  assert.deepEqual([kept.stoppedAfter, made.stoppedAfter], ['2026-09-05', '2026-09-05']);
});

test('an uncategorised split has no categoryId', () => {
  const s = mergedState();
  delete s.buckets[0].categoryId;
  const { kept, made } = split(s, ['BAKERY LEEDS']);
  assert.ok(!('categoryId' in kept) && !('categoryId' in made));
});

test('a description whose key belongs to another bucket moves without the key', () => {
  const s = mergedState();
  applyToState(s, assignBuckets(s, [txn('2026-09-06', -600, 'GREENGROCER'), txn('2026-09-07', -700, 'GREENGROCER')]));
  const owner = s.buckets[1];
  s.transactions.find((t) => t.amountMinor === -700).bucketId = s.buckets[0].id;
  const { made } = split(s, ['GREENGROCER']);
  assert.deepEqual(made.keys, []);
  assert.deepEqual(s.transactions.filter((t) => t.bucketId === made.id).map((t) => t.amountMinor), [-700]);
  assert.deepEqual(s.buckets.find((b) => b.id === owner.id), owner);
});

test('a bucket split out without its key is still shown in ordinary case', () => {
  const s = mergedState();
  applyToState(s, assignBuckets(s, [txn('2026-09-06', -600, 'GREENGROCER'), txn('2026-09-07', -700, 'GREENGROCER')]));
  s.transactions.find((t) => t.amountMinor === -700).bucketId = s.buckets[0].id;
  const { made } = split(s, ['GREENGROCER']);
  assert.deepEqual(made.keys, []);
  assert.equal(shownName(made, fullTuning), 'Greengrocer');
});

test('a split refuses none, all or an unknown description', () => {
  const s = mergedState();
  const { id } = s.buckets[0];
  for (const keys of [[], ['CORNER BAKERY', 'BAKERY LEEDS'], ['NOPE']]) assert.throws(() => splitBucket(s, id, keys));
  assert.throws(() => splitBucket(s, 'nope', ['BAKERY LEEDS']));
});

test('a repayment link stays with the original bucket', () => {
  const s = mergedState();
  s.accounts.push({ id: 'p', name: 'Card', currency: 'GBP', kind: 'placeholder', repaymentBucketIds: [s.buckets[0].id] });
  assert.equal(split(s, ['BAKERY LEEDS']).changes.put.accounts, undefined);
});

test("splitting a merged bucket leaves a Variable category's typical month unchanged", async () => {
  const s = await fixtureState();
  const variable = new Set(s.categories.filter((c) => c.kind === 'spend' && c.budgetType === 'variable').map((c) => c.id));
  const used = (b) => b.keys.length === 1 && s.transactions.some((t) => t.bucketId === b.id);
  const a = s.buckets.find((x) => variable.has(x.categoryId) && used(x)
    && s.buckets.some((y) => y.id !== x.id && y.categoryId === x.categoryId && used(y)));
  const b = s.buckets.find((y) => y.id !== a.id && y.categoryId === a.categoryId && used(y));
  applyToState(s, mergeBuckets(s, a.id, [b.id], { displayName: a.displayName, categoryId: a.categoryId }));
  const before = structuredClone(typicalMonth(s, fullTuning));
  const { changes } = splitBucket(s, a.id, [b.keys[0]]);
  assert.ok(changes.put.transactions.length > 0);
  applyToState(s, changes);
  assert.deepEqual(typicalMonth(s, fullTuning), before);
});

const showTuning = { keepCapitals: [], repeatedNameColumn: 22, repeatedNameMaxLength: 500 };

test('rename trims, refuses a blank name, and stores nothing when unchanged', () => {
  const s = mergedState();
  const { id } = s.buckets[0];
  assert.equal(renameBucket(s, id, '  My bakeries ', showTuning).put.buckets[0].displayName, 'My bakeries');
  assert.equal(renameBucket(s, id, 'BAKERY LEEDS ', showTuning).put.buckets[0].displayName, 'BAKERY LEEDS');
  assert.deepEqual(renameBucket(s, id, '   ', showTuning), { error: 'Enter a bucket name.' });
  assert.equal(renameBucket(s, id, 'Bakery Leeds', showTuning), null);
  assert.throws(() => renameBucket(s, 'nope', 'X', showTuning));
});

test('a rename changes only the name, and imports still land in the bucket', () => {
  const s = mergedState();
  s.buckets[0].stoppedAfter = '2026-12-01';
  const before = structuredClone(s.buckets[0]);
  applyToState(s, renameBucket(s, before.id, 'My bakeries', showTuning));
  assert.deepEqual(s.buckets, [{ ...before, displayName: 'My bakeries', ownName: true }]);
  assert.equal(assignBuckets(s, [txn('2026-10-01', -1, 'BAKERY LEEDS')]).put.transactions[0].bucketId, before.id);
});

/** A bank text holding the name twice, and five others of one description that fill the examples. */
const TWICE = 'EXAMPLE BAKERY'.padEnd(22) + 'EXAMPLE BAKERY';
const fiveTexts = [1234, 5678, 9012, 3456, 7890].map((d) => `TESCO STORES ${d}`);

test('a merge keeps the example that lets a repeated name show once', () => {
  const s = emptyState();
  applyToState(s, assignBuckets(s, [...fiveTexts.map((x) => txn('2026-09-01', -1, x)), txn('2026-09-02', -1, TWICE)]));
  const [tesco, bakery] = s.buckets;
  assert.equal(shownName(bakery, showTuning), 'Example Bakery');
  applyToState(s, mergeBuckets(s, tesco.id, [bakery.id], { displayName: bakery.displayName }));
  assert.equal(shownName(s.buckets[0], showTuning), 'Example Bakery');
  assert.equal(s.buckets[0].exampleRawTexts.length, 5);
});

test('both sides of a split keep the example that lets a repeated name show once', () => {
  const s = emptyState();
  const rows = [
    ...fiveTexts.map((x) => txn('2026-09-01', -1, x)), ...[2, 3, 4, 5, 6, 7].map((d) => txn(`2026-09-0${d}`, -1, TWICE)),
    txn('2026-09-08', -1, 'GREENGROCER'),
  ];
  applyToState(s, assignBuckets(s, rows));
  const [tesco, bakery, grocer] = s.buckets;
  applyToState(s, mergeBuckets(s, tesco.id, [bakery.id, grocer.id], { displayName: bakery.displayName }));
  const before = structuredClone(s);
  assert.equal(shownName(split(s, ['GREENGROCER']).kept, showTuning), 'Example Bakery');
  assert.equal(shownName(split(before, ['TESCO STORES', bakery.keys[0]]).made, showTuning), 'Example Bakery');
});

test("a typed name keeps its capitals, though it is the bank's own text", () => {
  const s = mergedState();
  const { id } = s.buckets[0];
  assert.equal(shownName(s.buckets[0], showTuning), 'Bakery Leeds');
  applyToState(s, renameBucket(s, id, 'BAKERY LEEDS', showTuning));
  assert.equal(shownName(s.buckets[0], showTuning), 'BAKERY LEEDS');
  assert.equal(renameBucket(s, id, 'BAKERY LEEDS', showTuning), null);
  applyToState(s, renameBucket(s, id, 'Bakery Leeds', showTuning));
  assert.equal(shownName(s.buckets[0], showTuning), 'Bakery Leeds');
});

test('a merge marks the name as typed only when the kept name was', () => {
  const s = mergedState();
  applyToState(s, assignBuckets(s, [txn('2026-09-06', -1, 'GREENGROCER')]));
  const [a, b] = s.buckets;
  assert.equal(mergeBuckets(s, a.id, [b.id], { displayName: 'GREENGROCER', ownName: true }).put.buckets[0].ownName, true);
  a.ownName = true;
  assert.ok(!('ownName' in mergeBuckets(s, a.id, [b.id], { displayName: 'GREENGROCER' }).put.buckets[0]));
});

test("a typed name stays on the original when its own text is split out, and isn't copied", () => {
  const s = mergedState();
  applyToState(s, renameBucket(s, s.buckets[0].id, 'BAKERY LEEDS', showTuning));
  const { kept, made } = split(s, ['BAKERY LEEDS']);
  assert.deepEqual([kept.displayName, kept.ownName], ['BAKERY LEEDS', true]);
  assert.ok(!('ownName' in made));
});
