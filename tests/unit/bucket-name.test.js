import { test } from 'node:test';
import assert from 'node:assert/strict';
import tuning from '../../src/tuning.js';
import { isBucketName, shownName, shownText, withoutRepeat } from '../../src/bucket-name.js';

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
  for (const [raw, expected] of cases) assert.equal(withoutRepeat(raw, 22), expected);
});

test('text without a repeated name is left alone', () => {
  for (const raw of ['', 'BORA BORA', 'EXAMPLE ENERGY', 'TRANSFER TO SAMPLE SAVINGS T',
    `${pad('ART')}Artisan Bakery, York`, `${pad('EXAMPLE BAKERY')}Leeds  `]) {
    assert.equal(withoutRepeat(raw, 22), raw);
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
    assert.equal(withoutRepeat(raw, 22), raw);
  }
  assert.equal(withoutRepeat(`${pad('EXAMPLEBAKERY')}Example Bakery`, 22), 'EXAMPLEBAKERY');
});
