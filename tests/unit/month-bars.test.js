import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barShares } from '../../src/month-bars.js';

const s = (/** @type {(number|null)[]} */ ...totals) => ({ cells: totals.map((total) => ({ total })) });

test('bars share one scale across accounts', () =>
  assert.deepEqual(barShares([s(100, 50), s(25, null)]), [[1, 0.5], [0.25, null]]));
test('spending below zero still draws bars', () =>
  assert.deepEqual(barShares([s(-100, -50, 20)]), [[1, 0.5, null]]));
test('a refund month has no bar', () => assert.deepEqual(barShares([s(100, -30)]), [[1, null]]));
test('all zero', () => assert.deepEqual(barShares([s(0, 0)]), [[0, 0]]));
test('one large refund does not turn many ordinary months into stubs', () =>
  assert.deepEqual(barShares([s(100, 100, 100, -150)]), [[1, 1, 1, null]]));
test('no accounts, or none covered', () => {
  assert.deepEqual(barShares([]), []);
  assert.deepEqual(barShares([s(null, null)]), [[null, null]]);
});
