// The browser tests start from data built in Node (seed.js) instead of importing it by hand. These
// check that it's the same data the app saves when the import is clicked through.
/** @import {Page} from '@playwright/test' */
import { test, expect } from '@playwright/test';
import { STORE_NAMES } from '../../src/db.js';
import { canonical } from './canonical.js';
import { clickThroughFixtureApp, setupFixtureApp, readStore } from './helpers.js';

/** Every store's rows. @param {Page} page */
async function dump(page) {
  /** @type {Record<string, any[]>} */
  const rows = {};
  for (const name of STORE_NAMES) rows[name] = await readStore(page, name);
  return rows;
}

test('clicking through the import gives the same data as fixtureState()', async ({ browser, baseURL }) => {
  const after = async (/** @type {(page: Page) => Promise<void>} */ setup) => {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    await setup(page);
    const rows = canonical(await dump(page));
    await context.close();
    return rows;
  };
  const clicked = await after(clickThroughFixtureApp);
  expect(clicked.transactions.length).toBeGreaterThan(0);
  expect(await after(setupFixtureApp)).toEqual(clicked);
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
