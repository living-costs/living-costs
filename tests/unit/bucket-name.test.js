import { test } from 'node:test';
import assert from 'node:assert/strict';
import tuning from '../../src/tuning.js';
import { shownName } from '../../src/bucket-name.js';

const show = (/** @type {string} */ displayName, keys = [displayName]) => shownName({ displayName, keys }, tuning.keepCapitals);

test('statement text is shown in ordinary case', () => {
  assert.equal(show('TESCO STORES'), 'Tesco Stores');
  assert.equal(show('AMAZON.CO.UK'), 'Amazon.co.uk');
  assert.equal(show('(NO DESCRIPTION)'), '(No Description)');
  assert.equal(show('CAFÉ ÉTOILE'), 'Café Étoile');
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
