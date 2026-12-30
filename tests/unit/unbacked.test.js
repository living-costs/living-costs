import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markUnbacked } from '../../src/unbacked.js';
import { emptyState } from '../../src/changes.js';

const category = { id: 'c', name: 'Pets', kind: 'spend', budgetType: 'variable', position: 0 };

test('a put or a delete outside settings adds a flagged settings row', () => {
  const s = emptyState();
  s.settings.lastBackupAt = '2026-12-03T09:00:00.000Z';
  const flagged = [{ ...s.settings, unbackedChanges: true }];
  assert.deepEqual(markUnbacked(s, { put: { categories: [category] } }), { put: { categories: [category], settings: flagged } });
  assert.deepEqual(markUnbacked(s, { del: { batches: ['b'] } }), { put: { settings: flagged }, del: { batches: ['b'] } });
  assert.equal('unbackedChanges' in s.settings, false); // never mutates
});

test('a settings row in the same changes is kept and flagged', () => {
  const s = emptyState();
  const row = { ...s.settings, offeredDefaultIds: ['pets'] };
  assert.deepEqual(markUnbacked(s, { put: { categories: [category], settings: [row] } }).put?.settings,
    [{ ...row, unbackedChanges: true }]);
});

test('settings alone, empty lists and no changes are returned as given', () => {
  const s = emptyState();
  for (const changes of [{}, { put: { settings: [s.settings] } }, { put: { categories: [] }, del: { rules: [] } }]) {
    assert.equal(markUnbacked(s, changes), changes);
  }
});

test('nothing is added when the flag is already on', () => {
  const s = emptyState();
  s.settings.unbackedChanges = true;
  const changes = { put: { categories: [category] } };
  assert.equal(markUnbacked(s, changes), changes);
});
