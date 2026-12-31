import { test } from 'node:test';
import assert from 'node:assert/strict';
import defaults from '../../src/default-categories.js';

const KINDS = ['spend', 'income', 'contribution', 'saving', 'transfer', 'ignore'];
const BUDGET_TYPES = ['fixed', 'variable', 'annual', 'oneoff'];
const BUDGETED_KINDS = ['spend', 'income', 'contribution', 'saving'];

test('IDs are unique', () => {
  const ids = defaults.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('names are unique, case-insensitively', () => {
  const names = defaults.map((c) => c.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
});

test('every kind is one of the six', () => {
  for (const c of defaults) assert.ok(KINDS.includes(c.kind), `${c.id}: ${c.kind}`);
});

test('budgetType is valid for budgeted kinds and absent for transfer and ignore', () => {
  for (const c of defaults) {
    if (BUDGETED_KINDS.includes(c.kind)) {
      assert.ok(BUDGET_TYPES.includes(c.budgetType), `${c.id} needs a budgetType`);
    } else {
      assert.equal('budgetType' in c, false, `${c.id} must not have a budgetType`);
    }
  }
});

test('has the 41-row starting list, first entry Coffee shops', () => {
  assert.equal(defaults.length, 41);
  assert.deepEqual(defaults[0], { id: 'coffee-shops', name: 'Coffee shops', kind: 'spend', budgetType: 'variable' });
});

test('Pet care is variable spending', () => {
  assert.deepEqual(defaults.find((c) => c.id === 'pet-care'),
    { id: 'pet-care', name: 'Pet care', kind: 'spend', budgetType: 'variable' });
});
