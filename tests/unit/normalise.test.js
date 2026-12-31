import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NORMALISER_VERSION, PREFIXES, normalise } from '../../src/normalise.js';

const TABLE = [
  ['AMAZON.CO.UK*AB12CD34E', undefined, 'AMAZON.CO.UK'],
  ['PAYPAL *SPOTIFY*X9Q2W7', undefined, 'SPOTIFY'],
  ['CARD PURCHASE TESCO STORES 2041', undefined, 'TESCO STORES'],
  ['CARD PURCHASE SQ *CORNER CAFE', undefined, 'CORNER CAFE'],
  ['GAMESHOP CB1234567890', undefined, 'GAMESHOP'],
  ['REF-202601-99887766 ACME', undefined, 'REF ACME'],
  ['CHB 2025110612345678-&--&-CHILD BENEFIT', undefined, 'CHB CHILD BENEFIT'],
  ['TRANSFER FROM 12345678 27NOV25', undefined, 'TRANSFER FROM'],
  ['INTEREST 30NOV25', undefined, 'INTEREST'],
  ['PAYMENT 01/10/2026 SHOP 01OCT', undefined, 'PAYMENT SHOP'],
  ['TO 11-22-33 SAVER', undefined, 'TO SAVER'],
  ['PAYMENT RECEIVED - THANK YOU', undefined, 'PAYMENT RECEIVED THANK YOU'],
  ['THE VERY LONG NAMED GARDEN CEN...', undefined, 'THE VERY LONG NAMED GARDEN CEN'],
  ['ZETTLE_*FARM SHOP', undefined, 'FARM SHOP'],
  ['  sumup  *market   stall ', undefined, 'MARKET STALL'],
  ['INV83 3WGC SUPPLIES', undefined, 'INV83 3WGC SUPPLIES'],
  ['CARD PURCHASE <b>BOLD</b> SHOP', undefined, '<B>BOLD</B> SHOP'],
  ['', 'SO', 'SO (NO DESCRIPTION)'],
  ['', undefined, '(NO DESCRIPTION)'],
  ['1234567', 'DD', 'DD (NO DESCRIPTION)'],
];

test('normalise table', () => {
  for (const [raw, type, expected] of TABLE) assert.equal(normalise(raw, type), expected, raw);
});

test('a final amount after a tab is left out', () => {
  const cases = [
    ['EXAMPLE SHOP\t12.50 US', 'EXAMPLE SHOP'], ['EXAMPLE SHOP\t8.00 USD', 'EXAMPLE SHOP'],
    ['EXAMPLE SHOP\t1,250.00 US', 'EXAMPLE SHOP'], ['EXAMPLE SHOP \t 12. ', 'EXAMPLE SHOP'],
    ['EXAMPLE SHOP 12.50 US', 'EXAMPLE SHOP 12.50 US'], ['EXAMPLE SHOP\tLEEDS', 'EXAMPLE SHOP LEEDS'],
    ['EXAMPLE SHOP\t12', 'EXAMPLE SHOP 12'], ['EXAMPLE SHOP\t12.50 EURO', 'EXAMPLE SHOP 12.50 EURO'],
    ['\t12.50 US', '12.50 US'],
  ];
  for (const [raw, expected] of cases) assert.equal(normalise(raw), expected, JSON.stringify(raw));
});

test('type fallback trims, upper-cases, ignores null and blank', () => {
  assert.equal(normalise('', ' dd '), 'DD (NO DESCRIPTION)');
  assert.equal(normalise('', null), '(NO DESCRIPTION)');
  assert.equal(normalise('', '   '), '(NO DESCRIPTION)');
});

test('version and prefixes', () => {
  assert.equal(NORMALISER_VERSION, 2);
  assert.deepEqual(PREFIXES, ['PAYPAL *', 'SQ *', 'SP ', 'MOLLIE *', 'ZETTLE_*', 'SUMUP *', 'CARD PURCHASE ']);
});

test('long runs of the characters the patterns look for normalise quickly', () => {
  const run = (/** @type {string} */ piece) => piece.repeat(Math.ceil(40_000 / piece.length)).slice(0, 40_000);
  // The X at the end makes a pattern that wants the end of the text fail at every start.
  for (const piece of ['.', '*', ' ', '-', '…', '&', '\t', ' \t', '\t1.', '.*', '. ', '* ', '.-', '.&…', '*.&- ', '**..', '1', '*1', '1/', '1JAN', '11-', 'SP ', 'SQ *']) {
    for (const raw of [run(piece), `${run(piece)}X`, `X${run(piece)}X`]) {
      const start = performance.now();
      normalise(raw);
      const ms = performance.now() - start;
      assert.ok(ms < 200, `${JSON.stringify(piece)} took ${Math.round(ms)} ms`);
    }
  }
});
