import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spreadsheetText } from '../../src/spreadsheet.js';

/** @returns {import('../../src/typical.js').Row} */
const row = (/** @type {string} */ name, /** @type {number} */ perMonth, extra = {}) =>
  ({ categoryId: `id-${name}`, name, budgetType: 'variable', perMonth, perYear: perMonth * 12, ...extra });
const lines = (/** @type {any[]} */ rows, currency = 'GBP') => spreadsheetText(rows, currency).text.split('\n');

test('a header, then rows by name whatever order they arrive in', () => {
  const rows = [row('Housing', 123456), row('groceries', 41250), row('Council tax', 18000)];
  assert.deepEqual(spreadsheetText(rows, 'GBP'), {
    text: 'Category\tPer month\nCouncil tax\t180.00\ngroceries\t412.50\nHousing\t1234.56', count: 3,
  });
  assert.equal(rows[0].name, 'Housing');
});

test('names that differ only in case keep one order', () => {
  const a = row('Gifts', 100);
  const b = row('gifts', 200);
  assert.deepEqual(lines([a, b]), lines([b, a]));
});

test('negative amounts, zero, and currencies without two places', () => {
  assert.deepEqual(lines([row('A', -500), row('B', 0)]).slice(1), ['A\t-5.00', 'B\t0.00']);
  assert.equal(lines([row('A', 1234)], 'JPY')[1], 'A\t1234');
  assert.equal(lines([row('A', 1234)], 'KWD')[1], 'A\t1.234');
});

test('rows only in the compared month are left out', () => {
  assert.equal(spreadsheetText([row('A', 100, { month: 300 }), row('B', 0, { month: 5, monthOnly: true })], 'GBP').text,
    'Category\tPer month\nA\t1.00');
  assert.equal(spreadsheetText([row('B', 0, { month: 5, monthOnly: true })], 'GBP').count, 0);
});

test('awkward names stay in one text cell', () => {
  const cell = (/** @type {string} */ name) => lines([row(name, 100)])[1];
  for (const c of ['=', '+', '-', '@']) assert.equal(cell(`${c}SUM(A1)`), `'${c}SUM(A1)\t1.00`);
  assert.equal(cell('Food\tand\r\ndrink'), 'Food and drink\t1.00');
  assert.equal(cell('\t=1+1'), "'=1+1\t1.00");
  assert.equal(cell('"Fun" money'), '"""Fun"" money"\t1.00');
  assert.equal(cell('The "fun" fund'), 'The "fun" fund\t1.00');
});
