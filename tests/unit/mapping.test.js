import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headerSignature, missingColumns, applyMapping, mappingProblems, keptColumns, droppedColumns } from '../../src/mapping.js';
import { parseCsv } from '../../src/csv.js';

/** @import {Mapping} from '../../src/types.js' */

const header = ['Date', 'Details', 'Type', 'Debit', 'Credit', 'Account'];
/** @type {Mapping} */
const dc = {
  headerSignature: headerSignature(header), dateColumn: 'Date', dateFormat: 'DD/MM/YYYY',
  descriptionColumn: 'Details', typeColumn: 'Type', accountIdColumn: 'Account',
  amount: { debit: 'Debit', credit: 'Credit' },
};
const row = (/** @type {number} */ n, /** @type {string[]} */ cells) => ({ rowNumber: n, cells });

test('headerSignature trims, lower-cases, strips BOM', () => {
  assert.equal(headerSignature(['﻿Date', ' Details ']), 'date,details');
});

test('debit/credit amounts', () => {
  const r = applyMapping(dc, header, [
    row(2, ['01/02/2025', 'SHOP', 'POS', '12.50', '', '']),
    row(3, ['02/02/2025', 'PAY', 'null', '', '.51', '']),
    row(4, ['03/02/2025', 'ZERO', '', '0.00', '', '']),
  ], 'GBP');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.rows, [
    { rowNumber: 2, date: '2025-02-01', amountMinor: -1250, rawText: 'SHOP', rawType: 'POS' },
    { rowNumber: 3, date: '2025-02-02', amountMinor: 51, rawText: 'PAY' },
    { rowNumber: 4, date: '2025-02-03', amountMinor: 0, rawText: 'ZERO' },
  ]);
  assert.ok(Object.is(r.rows[2].amountMinor, 0));
});

test('debit/credit errors', () => {
  const r = applyMapping(dc, header, [
    row(2, ['01/02/2025', 'A', '', '', '', '']),
    row(3, ['01/02/2025', 'B', '', '1.00', '2.00', '']),
    row(4, ['01/02/2025', 'C', '', '-1.00', '', '']),
    row(5, ['01/02/2025', 'D', '', '', '+2.00', '']),
    row(6, ['01/02/2025', 'E', '', '1,00.00', '', '']),
  ], 'GBP');
  assert.deepEqual(r.rows, []);
  assert.deepEqual(r.errors.map((e) => e.rowNumber), [2, 3, 4, 5, 6]);
  assert.equal(r.errors[0].message, 'No amount');
  assert.equal(r.errors[1].message, 'Both debit and credit');
  assert.match(r.errors[2].message, /-1\.00/);
  assert.match(r.errors[3].message, /\+2\.00/);
  assert.match(r.errors[4].message, /1,00\.00/);
});

test('quoted amounts with thousands separators, from CSV text', () => {
  const csv = parseCsv('Date,Desc,Amt\n01/02/2025,A,"-1,234.00"\n02/02/2025,B,"2,345.67"\n'
    + '03/02/2025,C,"1.234,56"\n04/02/2025,D,"-1.234,00"\n');
  /** @type {Mapping} */
  const m = { headerSignature: headerSignature(csv.header), dateColumn: 'Date', dateFormat: 'DD/MM/YYYY',
    descriptionColumn: 'Desc', amount: { single: 'Amt', signFlipped: false } };
  const r = applyMapping(m, csv.header, csv.rows, 'GBP');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.rows.map((x) => x.amountMinor), [-123400, 234567, 123456, -123400]);

  const dcCsv = parseCsv('Date,Details,Type,Debit,Credit,Account\n01/02/2025,A,,"1,234.00",,\n02/02/2025,B,,,"1.234,56",\n');
  const d = applyMapping(dc, dcCsv.header, dcCsv.rows, 'GBP');
  assert.deepEqual(d.errors, []);
  assert.deepEqual(d.rows.map((x) => x.amountMinor), [-123400, 123456]);
});

test('single amount, signed and flipped', () => {
  const h = ['Date', 'Desc', 'Amt'];
  /** @type {Mapping} */
  const m = { headerSignature: headerSignature(h), dateColumn: 'Date', dateFormat: 'DD/MM/YYYY',
    descriptionColumn: 'Desc', amount: { single: 'Amt', signFlipped: false } };
  const rows = [row(2, ['01/02/2025', '', '+12.58']), row(3, ['01/02/2025', ' x ', '-0.00']), row(4, ['01/02/2025', 'y', ''])];
  const r = applyMapping(m, h, rows, 'GBP');
  assert.deepEqual(r.rows.map((x) => x.amountMinor), [1258, 0]);
  assert.equal(r.rows[0].rawText, '');
  assert.equal(r.rows[1].rawText, ' x ');
  assert.ok(!('rawType' in r.rows[0]));
  assert.deepEqual(r.errors, [{ rowNumber: 4, message: 'No amount' }]);

  const f = applyMapping({ ...m, amount: { single: 'Amt', signFlipped: true } }, h,
    [row(2, ['01/02/2025', 'a', '46']), row(3, ['01/02/2025', 'b', '-23.40']), row(4, ['01/02/2025', 'c', '0'])], 'GBP');
  assert.deepEqual(f.rows.map((x) => x.amountMinor), [-4600, 2340, 0]);
  assert.ok(Object.is(f.rows[2].amountMinor, 0));
});

test('bad date and footer row do not stop other rows', () => {
  const r = applyMapping(dc, header, [
    row(2, ['31/02/2025', 'A', '', '1.00', '', '']),
    row(3, ['01/02/2025', 'B', '', '1.00', '', '']),
    row(4, ['Total', '', '', '', '123.45', '']),
    row(5, ['', '', '', '', '123.45', '']),
  ], 'GBP');
  assert.equal(r.rows.length, 1);
  assert.deepEqual(r.errors.map((e) => [e.rowNumber, e.message]), [[2, 'Bad date'], [4, 'Bad date'], [5, 'Bad date']]);
});

test('missingColumns ignores case and whitespace', () => {
  assert.deepEqual(missingColumns(dc, ['date', ' DETAILS ', 'Type', 'Debit', 'Credit', 'Account']), []);
  assert.deepEqual(missingColumns(dc, ['Date', 'Details']), ['Type', 'Account', 'Debit', 'Credit']);
});

test('identifiers: stripped, distinct, from failed rows too', () => {
  const r = applyMapping(dc, header, [
    row(2, ['01/02/2025', 'A', '', '1.00', '', "'11-22-33"]),
    row(3, ['bad', 'B', '', '1.00', '', ' 12345678 ']),
    row(4, ['01/02/2025', 'C', '', '1.00', '', '12345678']),
    row(5, ['01/02/2025', 'D', '', '1.00', '', '87654321']),
    row(6, ['01/02/2025', 'E', '', '1.00', '', ' ']),
    row(7, ['01/02/2025', 'F', '', '1.00', '', "'11-22-33"]),
  ], 'GBP');
  assert.deepEqual(r.identifiers, ['11-22-33', '12345678', '87654321']);
});

test('columns are matched case-insensitively', () => {
  const r = applyMapping(dc, ['date', 'DETAILS', 'type', 'debit', 'credit', 'account'],
    [row(2, ['01/02/2025', '<b>x</b>', '', '5', '', ''])], 'GBP');
  assert.equal(r.rows[0].amountMinor, -500);
  assert.equal(r.rows[0].rawText, '<b>x</b>');
});

test('refuses a header missing a mapped column', () => {
  const rows = [row(2, ['01/02/2025', 'A', '1.00'])];
  const cases = [
    ['Details', ['Date', 'Type', 'Debit', 'Credit', 'Account'], 'Missing column: Details'],
    ['Type', ['Date', 'Details', 'Debit', 'Credit', 'Account'], 'Missing column: Type'],
    ['Account', ['Date', 'Details', 'Type', 'Debit', 'Credit'], 'Missing column: Account'],
  ];
  for (const [, h, message] of cases) {
    const r = applyMapping(dc, /** @type {string[]} */ (h), rows, 'GBP');
    assert.deepEqual(r, { rows: [], identifiers: [], errors: [{ rowNumber: 1, message }] });
  }
});

test('refuses a header with a duplicated mapped column', () => {
  const h = ['Date', 'Details', 'Type', 'Debit', 'debit ', 'Credit', 'Account'];
  const r = applyMapping(dc, h, [row(2, ['01/02/2025', 'A', '', '1.00', '', '', ''])], 'GBP');
  assert.deepEqual(r, { rows: [], identifiers: [], errors: [{ rowNumber: 1, message: 'Column appears twice: Debit' }] });
});

test('mapping without type or account columns works on a header without them', () => {
  const h = ['Date', 'Details', 'Debit', 'Credit'];
  /** @type {Mapping} */
  const m = { headerSignature: headerSignature(h), dateColumn: 'Date', dateFormat: 'DD/MM/YYYY',
    descriptionColumn: 'Details', amount: { debit: 'Debit', credit: 'Credit' } };
  const r = applyMapping(m, h, [row(2, ['01/02/2025', 'A', '1.00', ''])], 'GBP');
  assert.equal(r.rows.length, 1);
  assert.deepEqual(r.errors, []);
});

test('mappingProblems lists missing and duplicated mapped columns, once each', () => {
  assert.deepEqual(mappingProblems(dc, header), []);
  assert.deepEqual(mappingProblems(dc, ['Date', 'Debit', 'debit ', 'Credit', 'Account', 'Type']),
    ['Missing column: Details', 'Column appears twice: Debit']);
});

const NEW_HEADER = ['Transaction Date', 'Transaction Type', 'Transaction Description', 'Debit Amount', 'Credit Amount', 'Balance'];
/** @type {Mapping} */
const signed = {
  headerSignature: 'transaction date,transaction type,transaction description,amount,balance',
  dateColumn: 'Transaction Date', dateFormat: 'DD/MM/YYYY', descriptionColumn: 'Transaction Description',
  typeColumn: 'Transaction Type', amount: { single: 'Amount', signFlipped: true },
};

test('keptColumns keeps what is still in the file and leaves the rest to choose', () => {
  assert.deepEqual(keptColumns(signed, NEW_HEADER), {
    amountStyle: 'single', signFlipped: true,
    dateColumn: 'Transaction Date', descriptionColumn: 'Transaction Description',
    typeColumn: 'Transaction Type', accountIdColumn: '',
    amountColumn: '', debitColumn: '', creditColumn: '',
  });
});

test('keptColumns keeps debit and credit columns, and drops a missing account number column', () => {
  const kept = keptColumns(dc, ['Date', 'Details', 'Type', 'Debit', 'Credit']);
  assert.equal(kept.amountStyle, 'split');
  assert.equal(kept.signFlipped, false);
  assert.equal(kept.debitColumn, 'Debit');
  assert.equal(kept.creditColumn, 'Credit');
  assert.equal(kept.amountColumn, '');
  assert.equal(kept.accountIdColumn, '');
});

test("keptColumns uses the file's spelling, and leaves out a column that appears twice", () => {
  const kept = keptColumns(dc, [' DATE', 'details', 'Type', 'Type', 'Debit', 'Credit', 'Account']);
  assert.equal(kept.dateColumn, ' DATE');
  assert.equal(kept.descriptionColumn, 'details');
  assert.equal(kept.typeColumn, '');
});

test('droppedColumns says which saved columns were not kept', () => {
  /** @type {Mapping} */
  const saved = {
    headerSignature: 'x', dateColumn: 'Date', dateFormat: 'DD/MM/YYYY', descriptionColumn: 'Text',
    typeColumn: 'Kind', accountIdColumn: 'Acct', amount: { single: 'Amount', signFlipped: false },
  };
  assert.deepEqual(droppedColumns(saved, ['Date', 'Text', 'Acct', 'Acct', 'Amount']), [
    'The saved Type column, "Kind", isn\'t in this file.',
    'The saved Account number column, "Acct", appears more than once in this file.',
  ]);
  assert.deepEqual(droppedColumns(saved, ['date', 'Text', 'Kind', 'Acct', 'Amount']), []); // as keptColumns matches
});

test('droppedColumns names every saved column, in the order of the form', () => {
  assert.deepEqual(droppedColumns(dc, []).map((s) => s.split(',')[0]), [
    'The saved Date column', 'The saved Description column', 'The saved Type column',
    'The saved Account number column', 'The saved Debit column', 'The saved Credit column',
  ]);
  assert.match(droppedColumns(signed, [])[3], /^The saved Amount column, /);
});
