import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barScale, barShares, mainDirection } from '../../src/month-bars.js';

const s = (/** @type {(number|null)[]} */ ...totals) => ({ cells: totals.map((total) => ({ total })) });

test('bars share one scale across accounts', () =>
  assert.deepEqual(barShares([s(100, 50), s(25, null)]), [[1, 0.5], [0.25, null]]));
test('spending below zero still draws bars', () =>
  assert.deepEqual(barShares([s(-100, -50, 20)]), [[1, 0.5, null]]));
test('a refund month has no bar', () => assert.deepEqual(barShares([s(100, -30)]), [[1, null]]));
test('all zero', () => assert.deepEqual(barShares([s(0, 0)]), [[0, 0]]));
test('one large refund does not turn many ordinary months into stubs', () =>
  assert.deepEqual(barShares([s(100, 100, 100, -150)]), [[1, 1, 1, null]]));
test('a refund larger than all the other months together is still the only month without a bar', () =>
  assert.deepEqual(barShares([s(100, 100, 100, -900)]), [[1, 1, 1, null]]));
test('mainDirection: the sign most non-zero totals have', () => {
  assert.equal(mainDirection([100, 100, 100, -900]), 1);
  assert.equal(mainDirection([0, 0, -5]), -1); // zero months don't count
});
test('mainDirection: the total decides a tie', () => {
  assert.equal(mainDirection([100, -30]), 1);
  assert.equal(mainDirection([30, -100]), -1);
  assert.equal(mainDirection([5, -5]), 0);
  assert.equal(mainDirection([]), 0);
});
test('each account has its own main direction, on the one scale', () =>
  assert.deepEqual(barShares([s(-100, -100, 50), s(50, 100, -20)]), [[1, 1, null], [0.5, 1, null]]));
test('a cell marked as going the other way has no bar', () =>
  assert.deepEqual(barShares([{ cells: [{ total: 100 }, { total: 80, against: 'in' }] }]), [[1, null]]));
test('barScale is the total that fills a whole bar, and at least 1', () => {
  assert.equal(barScale([s(100, 50, -30)]), 100);
  assert.equal(barScale([s(0, 0)]), 1);
});
test('no accounts, or none covered', () => {
  assert.deepEqual(barShares([]), []);
  assert.deepEqual(barShares([s(null, null)]), [[null, null]]);
});
