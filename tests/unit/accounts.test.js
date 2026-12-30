import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState } from '../../src/changes.js';
import { setAccountKind, skipCheck, setReminders } from '../../src/accounts.js';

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
