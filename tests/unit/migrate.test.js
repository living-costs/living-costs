import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STEPS, upgradeRaw, storedVersion, rowsAsBackup } from '../../src/migrate.js';
import { DATA_VERSION } from '../../src/version.js';
import { assignBuckets } from '../../src/buckets.js';
import { applyToState } from '../../src/changes.js';
import { pairKey } from '../../src/transfers.js';
import { validateBackup } from '../../src/backup.js';
import { restoreBackup } from './helpers/backup-facts.js';

/** @type {import('../../src/migrate.js').Normaliser} */
const n3 = (t) => `n3:${t}`;
/** @type {import('../../src/migrate.js').Normaliser} */
const n4 = (t) => `n4:${t}`;

/**
 * @param {number} to
 * @param {import('../../src/migrate.js').Normaliser} [rematchFrom]
 * @returns {import('../../src/migrate.js').Step}
 */
const trailStep = (to, rematchFrom) => ({
  to,
  run: (doc) => ({ ...doc, trail: [...(/** @type {number[]} */ (doc.trail) ?? []), to] }),
  ...(rematchFrom ? { rematchFrom } : {}),
});

/** @returns {Record<import('../../src/types.js').StoreName, unknown[]>} */
const emptyRows = () => ({
  settings: [], accounts: [], batches: [], transactions: [], buckets: [], rules: [],
  categories: [], overrides: [], transferPairs: [],
});

test('step to 3 turns a Transfer-kind "Savings" category into a Variable Saving one', () => {
  const step = STEPS[1];
  assert.equal(step.to, 3);
  const input = { categories: [
    { id: 'a', name: ' savings ', kind: 'transfer', position: 0 },
    { id: 'b', name: 'Savings', kind: 'spend', budgetType: 'fixed', position: 1 },
    { id: 'c', name: 'Savings pot', kind: 'transfer', position: 2 },
    'odd', null,
  ] };
  const out = step.run(input);
  assert.deepEqual(out.categories, [
    { id: 'a', name: ' savings ', kind: 'saving', budgetType: 'variable', position: 0 },
    { id: 'b', name: 'Savings', kind: 'spend', budgetType: 'fixed', position: 1 },
    { id: 'c', name: 'Savings pot', kind: 'transfer', position: 2 },
    'odd', null,
  ]);
  assert.equal(input.categories[0].kind, 'transfer'); // never mutates
  assert.deepEqual(step.run({ categories: 'x' }), { categories: 'x' });
  assert.deepEqual(step.run({}), {});
});

test('step to 4 changes nothing', () => {
  const step = STEPS[2];
  assert.equal(step.to, 4);
  const input = { categories: 'x', a: 1 };
  const out = step.run(input);
  assert.deepEqual(out, input);
  assert.notEqual(out, input);
  assert.deepEqual(step.run({}), {});
});

test('one step per version: STEPS[i].to is i + 2 and STEPS.length is DATA_VERSION - 1', () => {
  assert.equal(STEPS.length, DATA_VERSION - 1);
  STEPS.forEach((s, i) => assert.equal(s.to, i + 2));
});

test('step to 2 drops normaliserVersion from rules and leaves other shapes alone', () => {
  const step = STEPS[0];
  assert.deepEqual(step.run({ rules: 'x', a: 1 }), { rules: 'x', a: 1 });
  const input = { rules: [1, { id: 'r', normaliserVersion: 1 }] };
  assert.deepEqual(step.run(input), { rules: [1, { id: 'r' }] });
  assert.deepEqual(input, { rules: [1, { id: 'r', normaliserVersion: 1 }] });
  step.run(JSON.parse('{"rules":[{"__proto__":{"polluted":1},"id":"r"}]}'));
  assert.equal(/** @type {any} */ ({}).polluted, undefined);
});

// Version 6 data that a foreign amount split into two buckets, with one of each kind of decision.
const version6 = () => {
  /** @param {string} id @param {string} rawText @param {string} bucketId @param {number} amountMinor */
  const tx = (id, rawText, bucketId, amountMinor) => ({
    id, fingerprint: `f${id}`, accountId: 'a1', batchId: 'k1', date: `2026-10-0${id}`, amountMinor, currency: 'GBP', rawText, bucketId,
  });
  const [us, usd] = ['EXAMPLE SHOP\t12.50 US', 'EXAMPLE SHOP\t8.00 USD'];
  return {
    app: 'living-costs', schemaVersion: 6, exportedAt: '2026-11-04T10:00:00.000Z',
    accounts: [{ id: 'a1', name: 'Current', currency: 'GBP', kind: 'bank', repaymentBucketIds: [] }],
    batches: [{ id: 'k1', importId: 'i1', accountId: 'a1', fileName: 'made-up.csv', fileHash: 'a'.repeat(64),
      importedAt: '2026-11-01T10:00:00.000Z', rowCount: 5, coversFrom: '2026-10-01', coversTo: '2026-10-31' }],
    transactions: [tx('1', us, 'b1', -1000), tx('2', usd, 'b2', -650), tx('3', usd, 'b2', -640),
      tx('4', usd, 'b3', -500), tx('5', 'SAMPLE REFUND', 'b4', 1000)],
    buckets: [
      { id: 'b1', keys: ['EXAMPLE SHOP 12.50 US'], displayName: 'EXAMPLE SHOP 12.50 US', exampleRawTexts: [us], stoppedAfter: '2026-10-01' },
      { id: 'b2', keys: ['EXAMPLE SHOP 8.00 USD'], displayName: 'EXAMPLE SHOP 8.00 USD', exampleRawTexts: [usd], categoryId: 'c1' },
      { id: 'b3', keys: [], displayName: 'Monthly plan', ownName: true, exampleRawTexts: [usd], categoryId: 'c2' },
      { id: 'b4', keys: ['SAMPLE REFUND'], displayName: 'SAMPLE REFUND', exampleRawTexts: ['SAMPLE REFUND'] },
    ],
    rules: [{ id: 'r1', pattern: 'EXAMPLE SHOP 8.00 USD', matchType: 'keyAmount', amountMinor: -500,
      expected: { count: 1, period: 'month' }, bucketId: 'b3' }],
    categories: [
      { id: 'c1', name: 'Shopping', kind: 'spend', budgetType: 'variable', position: 0 },
      { id: 'c2', name: 'Subscriptions', kind: 'spend', budgetType: 'fixed', position: 1 },
    ],
    overrides: [
      { fingerprint: 'f2', categoryId: 'c2' },
      { fingerprint: 'f3', splits: [{ amountMinor: -600, categoryId: 'c1' }, { amountMinor: -40, categoryId: 'c2' }] },
    ],
    transferPairs: [{ key: pairKey('f1', 'f5'), fingerprintA: 'f1', fingerprintB: 'f5', status: 'rejected' }],
    offeredDefaultIds: [],
  };
};

test('version 6 data is rematched', () => {
  const before = version6();
  const v = validateBackup(version6());
  assert.deepEqual(v.ok ? [] : v.errors, []);
  const { data } = /** @type {any} */ (v);
  assert.equal(data.schemaVersion, 7);
  // Only names, keys and rule patterns differ.
  for (const k of /** @type {const} */ (['accounts', 'batches', 'transactions', 'categories', 'overrides', 'transferPairs', 'offeredDefaultIds'])) {
    assert.deepEqual(data[k], before[k], k);
  }
  const [b1, b2, b3, b4] = before.buckets;
  assert.deepEqual(data.buckets, [
    { ...b1, keys: [], displayName: 'EXAMPLE SHOP' },
    { ...b2, keys: ['EXAMPLE SHOP'], displayName: 'EXAMPLE SHOP' },
    b3, b4,
  ]);
  assert.deepEqual(data.rules, [{ ...before.rules[0], pattern: 'EXAMPLE SHOP' }]);

  const state = restoreBackup(version6(), 'version 6');
  assert.equal(state.settings.schemaVersion, 7);
  const next = { accountId: 'a1', batchId: 'k2', currency: 'GBP', rawText: 'EXAMPLE SHOP\t3.10 US' };
  applyToState(state, assignBuckets(state, [
    { ...next, id: '6', fingerprint: 'f6', date: '2026-11-02', amountMinor: -250 },
    { ...next, id: '7', fingerprint: 'f7', date: '2026-11-03', amountMinor: -500 }, // the amount rule's
  ]));
  assert.deepEqual(state.transactions.slice(-2).map((t) => t.bucketId), ['b2', 'b3']);
  assert.equal(state.buckets.length, 4);
  assert.equal(state.buckets.find((b) => b.id === 'b2')?.categoryId, 'c1');
});

test('version 6 amount rules that end up with one pattern are both kept, and no transaction moves', () => {
  const before = version6();
  // A second rule for the same amount, on the other description, with its own bucket and charge.
  before.buckets.push({ id: 'b5', keys: [], displayName: 'Other plan', ownName: true, exampleRawTexts: ['EXAMPLE SHOP\t12.50 US'] });
  before.rules.push({ ...before.rules[0], id: 'r2', pattern: 'EXAMPLE SHOP 12.50 US', bucketId: 'b5' });
  before.transactions.push({ ...before.transactions[0], id: '6', fingerprint: 'f6', amountMinor: -500, bucketId: 'b5' });
  before.batches[0].rowCount = 6;
  const v = validateBackup(structuredClone(before));
  assert.deepEqual(v.ok ? [] : v.errors, []);
  const { data } = /** @type {any} */ (v);
  assert.deepEqual(data.rules, before.rules.map((r) => ({ ...r, pattern: 'EXAMPLE SHOP' })));
  assert.deepEqual(data.transactions, before.transactions);
});

test('upgradeRaw runs steps in order, sets schemaVersion, and does not mutate', () => {
  const steps = [trailStep(2), trailStep(3), trailStep(4)];
  const input = { schemaVersion: 2, trail: [] };
  const { doc } = upgradeRaw(input, 2, steps);
  assert.deepEqual(doc.trail, [3, 4]);
  assert.equal(doc.schemaVersion, 4);
  assert.deepEqual(input, { schemaVersion: 2, trail: [] });
});

test('upgradeRaw returns the oldest rematchFrom in the run', () => {
  const steps = [trailStep(2), trailStep(3, n3), trailStep(4, n4)];
  assert.equal(upgradeRaw({}, 2, steps).rematchFrom, n3);
  assert.equal(upgradeRaw({}, 3, steps).rematchFrom, n4);
  assert.equal(upgradeRaw({}, 4, steps).rematchFrom, undefined);
});

test('storedVersion: fresh, no settings row, a number, junk', () => {
  assert.equal(storedVersion(emptyRows()), null);
  assert.equal(storedVersion({ ...emptyRows(), accounts: [{ id: 'a' }] }), 1);
  assert.equal(storedVersion({ ...emptyRows(), settings: [{ id: 'settings', schemaVersion: 2 }] }), 2);
  assert.ok(Number.isNaN(storedVersion({ ...emptyRows(), settings: [{ id: 'settings', schemaVersion: 'x' }] })));
  assert.ok(Number.isNaN(storedVersion({ ...emptyRows(), settings: [{ id: 'settings', schemaVersion: 0 }] })));
});

test('rowsAsBackup holds every store and the old version', () => {
  const rows = {
    ...emptyRows(),
    settings: [{ id: 'settings', schemaVersion: 1, offeredDefaultIds: ['d1'] }],
    accounts: [{ id: 'a' }], batches: [{ id: 'b' }], transactions: [{ id: 't' }], buckets: [{ id: 'k' }],
    rules: [{ id: 'r' }], categories: [{ id: 'c' }], overrides: [{ fingerprint: 'f' }], transferPairs: [{ key: 'p' }],
  };
  const now = new Date('2026-11-06T10:00:00.000Z');
  assert.deepEqual(rowsAsBackup(rows, 1, now), {
    app: 'living-costs', schemaVersion: 1, exportedAt: '2026-11-06T10:00:00.000Z',
    accounts: [{ id: 'a' }], batches: [{ id: 'b' }], transactions: [{ id: 't' }], buckets: [{ id: 'k' }],
    rules: [{ id: 'r' }], categories: [{ id: 'c' }], overrides: [{ fingerprint: 'f' }], transferPairs: [{ key: 'p' }],
    offeredDefaultIds: ['d1'],
  });
  assert.deepEqual(rowsAsBackup(emptyRows(), 1, now).offeredDefaultIds, []);
});
