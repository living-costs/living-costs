import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeText, typeText } from '../../src/ui/typical.js';

const m = (/** @type {number} */ minor) => (minor / 100).toFixed(2);
test('changeText', () => {
  assert.equal(changeText(0, m), 'same');
  assert.equal(changeText(-7300, m), '73.00 less');
  assert.equal(changeText(5500, m), '55.00 more');
  // a negative Left over that got worse: -20000 typical, -50000 month
  assert.equal(changeText(-50000 - -20000, m), '300.00 less');
});

const money = (/** @type {number} */ minor) => `£${(minor / 100).toFixed(2)}`;
test('typeText: the type, with a variable category\'s range', () => {
  const of = (/** @type {object} */ r) => typeText(/** @type {any} */ (r), money);
  assert.equal(of({ budgetType: 'fixed' }), 'Fixed');
  // Per year already has the annual total.
  assert.equal(of({ budgetType: 'annual', perYear: 180000 }), 'Annual');
  assert.equal(of({ budgetType: 'variable', range: [65014, 89840] }), 'Variable, £650.14–£898.40');
  assert.equal(of({ budgetType: 'variable', range: [4720, 4720] }), 'Variable, £47.20');
  assert.equal(of({ budgetType: 'variable' }), 'Variable');
});
