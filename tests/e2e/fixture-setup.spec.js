// The browser tests start from data built in Node (seed.js) instead of importing it by hand. These
// check that it's the same data the app saves when the import is clicked through.
/** @import {Page} from '@playwright/test' */
import { test, expect } from '@playwright/test';
import { STORE_NAMES } from '../../src/db.js';
import { canonical } from './canonical.js';
import {
  clickThroughFixtureApp, setupFixtureApp, readStore, importFiles, FIXTURE_ACCOUNTS,
} from './helpers.js';
import { importedState } from '../unit/helpers/fixture-state.js';
import { seedApp } from './seed.js';

/** Every store's rows. @param {Page} page */
async function dump(page) {
  /** @type {Record<string, any[]>} */
  const rows = {};
  for (const name of STORE_NAMES) rows[name] = await readStore(page, name);
  return rows;
}

/**
 * What the app has saved after `setup`, in a browser of its own, ready to compare.
 * @param {import('@playwright/test').Browser} browser
 * @param {string | undefined} baseURL
 * @param {(page: Page) => Promise<void>} setup
 */
async function rowsAfter(browser, baseURL, setup) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await setup(page);
  const rows = canonical(await dump(page));
  await context.close();
  return rows;
}

test('clicking through the import gives the same data as fixtureState()', async ({ browser, baseURL }) => {
  const clicked = await rowsAfter(browser, baseURL, clickThroughFixtureApp);
  expect(clicked.transactions.length).toBeGreaterThan(0);
  expect(await rowsAfter(browser, baseURL, setupFixtureApp)).toEqual(clicked);
});

test('importing two files with their own dates gives the same data as importedState()', async ({ browser, baseURL }) => {
  const clicked = await rowsAfter(browser, baseURL, async (page) => {
    await page.goto('./');
    await importFiles(page, { files: ['bank-a-current.csv'], account: FIXTURE_ACCOUNTS.bankA });
    await importFiles(page, { files: ['card.csv'], account: FIXTURE_ACCOUNTS.card });
    await expect.poll(async () => (await readStore(page, 'batches')).length).toBe(2);
  });
  expect(clicked.transactions.length).toBeGreaterThan(0);
  const seeded = async (/** @type {Page} */ page) => seedApp(page, await importedState(['bankA', 'card']));
  expect(await rowsAfter(browser, baseURL, seeded)).toEqual(clicked);
});

test('the comparison notices a changed amount or category', async ({ page }) => {
  await setupFixtureApp(page);
  const rows = await dump(page);
  const before = canonical(rows);
  expect(canonical(structuredClone(rows))).toEqual(before);

  const amount = structuredClone(rows);
  amount.transactions[0].amountMinor += 1;
  expect(canonical(amount)).not.toEqual(before);

  const category = structuredClone(rows);
  const bucket = category.buckets.find((b) => b.categoryId);
  bucket.categoryId = category.categories.find((c) => c.id !== bucket.categoryId).id;
  expect(canonical(category)).not.toEqual(before);
});
