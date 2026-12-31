import { test } from 'node:test';
import assert from 'node:assert/strict';
import tuning from '../../src/tuning.js';
import { exampleTransactions, isBucketName, isStatementName, shownName, shownText, withoutRepeat } from '../../src/bucket-name.js';

const show = (/** @type {string} */ displayName, keys = [displayName]) => shownName({ displayName, keys, exampleRawTexts: [] }, tuning);

test('statement text is shown in ordinary case', () => {
  assert.equal(show('TESCO STORES'), 'Tesco Stores');
  assert.equal(show('AMAZON.CO.UK'), 'Amazon.co.uk');
  assert.equal(show('(NO DESCRIPTION)'), '(No Description)');
  assert.equal(show('CAFÉ ÉTOILE'), 'Café Étoile');
});

test('a name marked as typed is shown as typed, even if it is statement text or repeats itself', () => {
  const typed = (/** @type {string} */ displayName, exampleRawTexts = [displayName]) =>
    ({ displayName, keys: [displayName], exampleRawTexts, ownName: /** @type {const} */ (true) });
  assert.equal(shownName(typed('LIDL'), tuning), 'LIDL');
  assert.equal(shownText('LIDL', typed('LIDL'), tuning), 'LIDL');
  const twice = 'EXAMPLE BAKERY'.padEnd(22) + 'EXAMPLE BAKERY';
  assert.equal(shownName(typed('EXAMPLE BAKERY EXAMPLE BAKERY', [twice]), tuning), 'EXAMPLE BAKERY EXAMPLE BAKERY');
});

test('some words stay in capitals', () => {
  assert.equal(show('HMRC PAYE'), 'HMRC Paye');
  assert.equal(show('DVLA VEHICLE TAX'), 'DVLA Vehicle Tax');
  assert.equal(show('AXA INSURANCE'), 'AXA Insurance');
  assert.equal(show('ATM WITHDRAWAL'), 'ATM Withdrawal');
  assert.equal(show('SAINSBURYS S/MKT'), 'Sainsburys S/MKT');
  assert.equal(show('EE LIMITED'), 'EE Limited');
  assert.equal(show('IKEA'), 'IKEA');
  assert.equal(show('M25 SERVICES'), 'M25 Services');
  assert.equal(show('J DOE'), 'J Doe');
});

test('a word whose only vowel has an accent is not taken for initials', () => {
  assert.equal(show('CRÊPE BLÉ'), 'Crêpe Blé');
});

test('a name the user typed is left alone', () => {
  assert.equal(show('MY SHOP', ['TESCO STORES']), 'MY SHOP');
  assert.equal(show('Tesco stores', ['TESCO STORES']), 'Tesco stores');
});

test('a name that an example normalises to is statement text, though no key holds it', () => {
  const shop = { displayName: 'EXAMPLE SHOP', keys: [], exampleRawTexts: ['EXAMPLE SHOP'] };
  assert.equal(shownName(shop, tuning), 'Example Shop');
  assert.equal(shownText('EXAMPLE SHOP', shop, tuning), 'Example Shop');
  assert.equal(shownName({ ...shop, ownName: true }, tuning), 'EXAMPLE SHOP');
  assert.equal(shownName({ ...shop, exampleRawTexts: [] }, tuning), 'EXAMPLE SHOP');
});

test('a repeat is left out of a name that no key holds', () => {
  const raw = 'EXAMPLE BAKERY'.padEnd(22) + 'EXAMPLE BAKERY';
  assert.equal(shownName({ displayName: 'EXAMPLE BAKERY EXAMPLE BAKERY', keys: [], exampleRawTexts: [raw] }, tuning), 'Example Bakery');
});

test('isStatementName uses the normaliser it is given', () => {
  const b = { displayName: 'OLD EXAMPLE SHOP', keys: [], exampleRawTexts: ['EXAMPLE SHOP'] };
  const old = (/** @type {string} */ raw) => `OLD ${raw}`;
  assert.equal(isStatementName(b), false);
  assert.equal(isStatementName(b, old), true);
  assert.equal(isStatementName({ ...b, displayName: 'EXAMPLE SHOP' }, old), false);
  assert.equal(isStatementName({ ...b, ownName: true }, old), false);
});

test('a name with no letters is left alone', () => assert.equal(show('--'), '--'));

const energy = { displayName: 'EXAMPLE ENERGY', keys: ['EXAMPLE ENERGY', 'EXAMPLE ENERGY DD'], exampleRawTexts: [] };
const text = (/** @type {string} */ raw, /** @type {typeof energy|undefined} */ bucket) => shownText(raw, bucket, tuning);

test('text that is the bucket name is shown as the name is', () => {
  assert.equal(text('EXAMPLE ENERGY', energy), 'Example Energy');
  assert.equal(text(' Example  ENERGY ', energy), 'Example Energy');
});

test('any other text stays exactly as the bank wrote it', () => {
  assert.equal(text('CARD PURCHASE EXAMPLE ENERGY', energy), 'CARD PURCHASE EXAMPLE ENERGY');
  assert.equal(text('EXAMPLE ENERGY DD', energy), 'EXAMPLE ENERGY DD'); // merged in
  assert.equal(text('EXAMPLE ENERGY', { ...energy, displayName: 'Power' }), 'EXAMPLE ENERGY'); // renamed
  assert.equal(text('EXAMPLE ENERGY', undefined), 'EXAMPLE ENERGY');
});

const pad = (/** @type {string} */ name) => name.padEnd(22);

test('a repeated name is left out', () => {
  const cases = [
    [`${pad('EXAMPLE BAKERY')}Example Bakery, Leeds`, 'EXAMPLE BAKERY, Leeds'],
    [`${pad('SAMPLE CAFE')}Sample Cafe, Ghent\t4.`, 'SAMPLE CAFE, Ghent'],       // cut-off amount
    [`${pad('SAMPLE CAFE')}Sample Cafe\t4.50`, 'SAMPLE CAFE'],
    ['EXAMPLEONLINEBOOKSHOPS\tExampleonlinebookshop', 'EXAMPLEONLINEBOOKSHOPS'], // cut-off copy
    ['EXAMPLE FURNITURE LTD Example Furniture Ltd,', 'EXAMPLE FURNITURE LTD'],   // one space
    [`${pad('MADE UP, THANKS')}Made Up, Thanks\t\t\t`, 'MADE UP, THANKS'],       // comma in the name
    ['INVENTED TOLL 1234567890\tInvented Toll 12345', 'INVENTED TOLL 1234567890'],
    ['SAMPLE   7654321098765\tSample   765432', 'SAMPLE   7654321098765'],
  ];
  for (const [raw, expected] of cases) assert.equal(withoutRepeat(raw, tuning), expected);
});

test('text without a repeated name is left alone', () => {
  for (const raw of ['', 'BORA BORA', 'EXAMPLE ENERGY', 'TRANSFER TO SAMPLE SAVINGS T',
    `${pad('ART')}Artisan Bakery, York`, `${pad('EXAMPLE BAKERY')}Leeds  `]) {
    assert.equal(withoutRepeat(raw, tuning), raw);
  }
});

const BAKERY = `${pad('EXAMPLE BAKERY')}Example Bakery, Leeds`;
const KEY = 'EXAMPLE BAKERY EXAMPLE BAKERY, LEEDS';
const bakery = { displayName: KEY, keys: [KEY], exampleRawTexts: ['CARD PURCHASE OTHER', BAKERY] };

test('a bucket name leaves out the repeat, using an example', () => {
  assert.equal(shownName(bakery, tuning), 'Example Bakery, Leeds');
  assert.equal(shownText(BAKERY, bakery, tuning), 'Example Bakery, Leeds');
  assert.equal(isBucketName(BAKERY, bakery, tuning), true);
});

test('a bucket name with no matching example is shown whole', () => {
  assert.equal(shownName({ ...bakery, exampleRawTexts: [] }, tuning), 'Example Bakery Example Bakery, Leeds');
});

test('a typed name is never shortened, and its text still leaves out the repeat', () => {
  const typed = { ...bakery, displayName: 'Bakery treats         Bakery treats' };
  assert.equal(shownName(typed, tuning), typed.displayName);
  assert.equal(shownText(BAKERY, typed, tuning), 'EXAMPLE BAKERY, Leeds');
  assert.equal(shownText(BAKERY, undefined, tuning), 'EXAMPLE BAKERY, Leeds');
});

test('a name that would be lost without the repeat is kept', () => {
  const b = { displayName: 'INVENTEDPARKINGCO12', keys: ['INVENTEDPARKINGCO12'], exampleRawTexts: ['INVENTEDPARKINGCO123456\tInventedparkingco12'] };
  assert.equal(shownName(b, tuning), 'INVENTEDPARKINGCO12');
});

test('text is left alone when searching for the shorter form would not find it', () => {
  // The copies are spaced differently, so "EXAMPLEBAKERY, Leeds" is nowhere in the stored text.
  for (const raw of [`${pad('EXAMPLEBAKERY')}Example Bakery, Leeds`, `${pad('EXAMPLE BAKERY')}ExampleBakery, Leeds`]) {
    assert.equal(withoutRepeat(raw, tuning), raw);
  }
  assert.equal(withoutRepeat(`${pad('EXAMPLEBAKERY')}Example Bakery`, tuning), 'EXAMPLEBAKERY');
});

test('text over the length limit is shown in full', () => {
  // Two copies of a name, padded so the whole text has the given length.
  const twice = (/** @type {number} */ length) => 'EXAMPLE BAKERY'.padEnd(length - 14) + 'EXAMPLE BAKERY';
  assert.equal(withoutRepeat(twice(500), tuning), 'EXAMPLE BAKERY');
  assert.equal(withoutRepeat(twice(501), tuning), twice(501));
  assert.equal(withoutRepeat(twice(501), { ...tuning, repeatedNameMaxLength: 501 }), 'EXAMPLE BAKERY');
});

/** Transactions with these texts, newest first. */
const newestFirst = (/** @type {string[]} */ ...texts) => texts.map((rawText, i) => ({
  id: `t${i}`, fingerprint: `f${i}`, accountId: 'a', batchId: 'b', date: `2026-09-${20 - i}`, amountMinor: -100, currency: 'GBP', rawText, bucketId: 'k',
}));
const examplesFor = (/** @type {ReturnType<typeof newestFirst>} */ txns, /** @type {{displayName: string, keys: string[]}} */ named) =>
  exampleTransactions(txns, { id: 'k', exampleRawTexts: [], ...named }, tuning).map((t) => t.id);

test('examples differ in the text shown, not only in the stored text', () => {
  const txns = newestFirst('EXAMPLE BAKERY, Leeds', BAKERY, 'SAMPLE CAFE', 'MADE UP SHOP');
  const named = { displayName: 'Treats', keys: [] };
  assert.deepEqual(examplesFor(txns, named), ['t0', 't2', 't3']);
  assert.deepEqual(examplesFor([...txns].reverse(), named), ['t0', 't2', 't3'], 'in any order');
});

test('texts that are only the bucket name count as one', () => {
  const txns = newestFirst('EXAMPLE ENERGY', 'Example  energy', 'EXAMPLE ENERGY DD', 'EXAMPLE ENERGY REF');
  assert.deepEqual(examplesFor(txns, { displayName: 'EXAMPLE ENERGY', keys: ['EXAMPLE ENERGY'] }), ['t0', 't2', 't3']);
});

test('examples are filled up with the newest others', () => {
  const named = { displayName: 'Treats', keys: [] };
  assert.deepEqual(examplesFor(newestFirst('SAMPLE CAFE', 'SAMPLE CAFE', 'MADE UP SHOP'), named).sort(), ['t0', 't1', 't2']);
  assert.deepEqual(examplesFor(newestFirst('SAMPLE CAFE', 'SAMPLE CAFE', 'SAMPLE CAFE', 'MADE UP SHOP'), named), ['t0', 't1', 't3']);
});
