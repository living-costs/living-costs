import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyToState, emptyState } from '../../src/changes.js';
import { rowsToState } from '../../src/db.js';
import { compareAccounts, setAccountKind, skipCheck, setReminders } from '../../src/accounts.js';

const acct = (id, kind) => ({ id, name: id, currency: 'GBP', kind, repaymentBucketIds: [] });
const state = () => {
  const s = emptyState();
  s.accounts = [acct('A', 'bank'), acct('P', 'placeholder')];
  return s;
};

test('a bank account becomes savings', () => {
  assert.deepEqual(setAccountKind(state(), 'A', 'savings'), { put: { accounts: [acct('A', 'savings')] } });
});

test('a placeholder, an unknown id and an unchanged kind change nothing', () => {
  const s = state();
  assert.deepEqual(setAccountKind(s, 'P', 'bank'), {});
  assert.deepEqual(setAccountKind(s, 'nope', 'bank'), {});
  assert.deepEqual(setAccountKind(s, 'A', 'bank'), {});
});

test('skipping a check records its month', () => {
  assert.deepEqual(skipCheck(state(), 'A', '2027-01'),
    { put: { accounts: [{ ...acct('A', 'bank'), skippedCheck: '2027-01' }] } });
});

test('reminders turn off and on again, leaving no field behind', () => {
  const s = state();
  const off = { ...acct('A', 'bank'), remindersOff: true };
  assert.deepEqual(setReminders(s, 'A', false), { put: { accounts: [off] } });
  s.accounts[0] = off;
  assert.deepEqual(setReminders(s, 'A', true), { put: { accounts: [acct('A', 'bank')] } });
});

test('reminder changes that change nothing, or name an unknown or placeholder account, are empty', () => {
  const s = state();
  s.accounts[0].skippedCheck = '2027-01';
  assert.deepEqual(skipCheck(s, 'A', '2027-01'), {});
  assert.deepEqual(setReminders(s, 'A', true), {});
  for (const id of ['P', 'nope']) {
    assert.deepEqual(skipCheck(s, id, '2027-01'), {});
    assert.deepEqual(setReminders(s, id, false), {});
  }
});

const named = (id, kind, name) => ({ ...acct(id, kind), name });
// In the right order. The IDs run the other way, so ID order fails.
const ORDERED = [
  named('a9', 'bank', 'Bank A current'),
  named('a8', 'bank', 'bank B joint'),
  named('a7', 'bank', 'Bank C'),
  named('a6', 'card', 'Card one'),
  named('a5', 'card', 'card two'),
  named('a4', 'savings', 'A savings'),
  named('a3', 'placeholder', 'Another card'),
  named('a2', 'placeholder', 'Zed card'),
];
const ids = (accounts) => accounts.map((a) => a.id);
const sortedState = () => {
  const s = emptyState();
  applyToState(s, { put: { accounts: ORDERED.toReversed() } });
  return s;
};

test('accounts sort by kind, then name ignoring case, with cards not imported last', () => {
  assert.deepEqual(ids(ORDERED.toReversed().sort(compareAccounts)), ids(ORDERED));
});

test('accounts whose names differ only in case, or not at all, sort by id', () => {
  const same = [named('x1', 'bank', 'Joint'), named('x2', 'bank', 'joint'), named('x3', 'bank', 'Joint')];
  assert.deepEqual(ids(same.toReversed().sort(compareAccounts)), ['x1', 'x2', 'x3']);
});

test('loaded accounts are sorted', () => {
  const rows = {
    settings: [], accounts: ORDERED.toReversed(), batches: [], transactions: [], buckets: [],
    rules: [], categories: [], overrides: [], transferPairs: [],
  };
  assert.deepEqual(ids(rowsToState(rows).accounts), ids(ORDERED));
});

test('accounts stay sorted when they are all put at once, as a restore does', () => {
  assert.deepEqual(ids(sortedState().accounts), ids(ORDERED));
});

test('accounts stay sorted after adding, renaming, changing kind and deleting', () => {
  const s = sortedState();
  applyToState(s, { put: { accounts: [named('a1', 'card', 'Card three')] } });
  assert.deepEqual(ids(s.accounts), ['a9', 'a8', 'a7', 'a6', 'a1', 'a5', 'a4', 'a3', 'a2']);
  applyToState(s, { put: { accounts: [named('a9', 'bank', 'Your bank')] } });
  assert.deepEqual(ids(s.accounts), ['a8', 'a7', 'a9', 'a6', 'a1', 'a5', 'a4', 'a3', 'a2']);
  applyToState(s, setAccountKind(s, 'a8', 'savings'));
  assert.deepEqual(ids(s.accounts), ['a7', 'a9', 'a6', 'a1', 'a5', 'a4', 'a8', 'a3', 'a2']);
  applyToState(s, { del: { accounts: ['a6'] } });
  assert.deepEqual(ids(s.accounts), ['a7', 'a9', 'a1', 'a5', 'a4', 'a8', 'a3', 'a2']);
});
