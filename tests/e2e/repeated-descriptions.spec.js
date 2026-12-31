// A merchant's name that the bank puts in a description twice is shown once. All made up.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import {
  expectNoAxeViolations, trackCspViolations, importFiles, readStore, openScreen, pickFiles, chooseAccount, fillMapping, fixturePath,
} from './helpers.js';

const pad = (/** @type {string} */ name) => name.padEnd(22);
const BAKERY = `${pad('EXAMPLE BAKERY')}Example Bakery, Leeds`;
const CSV = ['"Transaction Date","Transaction Cleared Date","Transaction Type","Transaction Description","Transaction Amount"',
  `"02/09/2026","03/09/2026","Purchase","${BAKERY}","90.00"`,
  `"03/09/2026","04/09/2026","Purchase","${pad('SAMPLE CAFE')}Sample Cafe, Ghent\t4.","4.10"`,
  `"04/09/2026","05/09/2026","Purchase","${pad('SAMPLE CAFE')}Sample Cafe, Ghent\t7.","7.20"`,
  '"05/09/2026","06/09/2026","Purchase","INVENTED TOLL 1234567890\tInvented Toll 12345","3.00"',
  '"06/09/2026","07/09/2026","Purchase","BORA BORA","12.00"'].join('\n');

/** @param {import('@playwright/test').Page} page */
const search = (page) => page.getByLabel('Search transactions');
/** @param {import('@playwright/test').Page} page */
const bakeryCountsAs = (page) => page.getByRole('combobox', { name: 'Counts as for Example Bakery, Leeds on 02/09/2026', exact: true });

test.beforeEach(async ({ page }, testInfo) => {
  await trackCspViolations(page);
  await page.goto('./');
  await expect(page.locator('#screen h2')).toHaveText('Help');
  const file = testInfo.outputPath('repeats.csv');
  fs.writeFileSync(file, CSV);
  await importFiles(page, { files: [file], account: { new: { name: 'Credit card', kind: 'card' }, mapping: 'card' } });
});

test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => window.__csp)).toEqual([]);
});

test('descriptions show the name once', async ({ page }) => {
  await openScreen(page, 'Transactions');
  await expect(page.locator('table.transactions .raw')).toHaveText([
    'Bora Bora', 'INVENTED TOLL 1234567890', 'Sample Cafe, Ghent', 'Sample Cafe, Ghent', 'Example Bakery, Leeds',
  ]);
  expect((await readStore(page, 'transactions')).map((t) => t.rawText)).toContain(BAKERY);
  await expectNoAxeViolations(page);
});

test('searching for the text as shown finds the row', async ({ page }) => {
  await openScreen(page, 'Transactions');
  await search(page).fill('Example Bakery, Leeds');
  await expect(page.locator('#screen').getByText('Showing 1 of 1.', { exact: true })).toBeVisible();
});

test('the split dialog and Counts as use the shown text', async ({ page }) => {
  await openScreen(page, 'Transactions');
  await bakeryCountsAs(page).selectOption({ label: 'Split…' });
  await expect(page.getByRole('dialog', { name: 'Split transaction' }).locator('.raw')).toHaveText('Example Bakery, Leeds');
});

test('bucket names show the name once', async ({ page }) => {
  await openScreen(page, 'Categorise');
  await expect(page.locator('#card-heading')).toHaveText('Example Bakery, Leeds');

  await openScreen(page, 'Buckets');
  await expect(page.getByRole('combobox', { name: 'Category for Example Bakery, Leeds', exact: true })).toHaveCount(1);
  const cafes = page.getByRole('combobox', { name: 'Category for Sample Cafe, Ghent', exact: true });
  // Its two purchases differ only by an amount after a tab, so they share one bucket.
  await expect(cafes).toHaveCount(1);
  await cafes.selectOption({ label: 'Gifts' });
  await expect.poll(async () => (await readStore(page, 'buckets')).filter((b) => b.categoryId).length).toBe(1);
  const [cafe] = (await readStore(page, 'buckets')).filter((b) => b.categoryId);
  const held = (await readStore(page, 'transactions')).filter((t) => t.bucketId === cafe.id);
  expect(held.map((t) => t.rawText.split('\t')[1]).sort()).toEqual(['4.', '7.']);
});

test('transfers show the name once', async ({ page }, testInfo) => {
  const file = testInfo.outputPath('bank.csv');
  const header = fs.readFileSync(fixturePath('bank-a-current.csv'), 'utf8').split('\r\n')[0];
  fs.writeFileSync(file, `${header}\r\n03/09/2026,FPI,'11-22-33,12345678,EXAMPLE CREDIT,,90.00,100.00\r\n`);
  await importFiles(page, { files: [file], account: { new: { name: 'Bank A current', kind: 'bank' }, mapping: 'bankA' } });
  await openScreen(page, 'Transfers');
  await expect(page.locator('.pairs .side').filter({ hasText: 'Credit card' }).locator('.raw')).toHaveText('Example Bakery, Leeds');
});

test("the import preview keeps the bank's text", async ({ page }, testInfo) => {
  const file = testInfo.outputPath('more.csv');
  fs.writeFileSync(file, `${CSV}\n"07/09/2026","08/09/2026","Purchase","MADE UP SHOP","1.00"`);
  await pickFiles(page, [file]);
  await chooseAccount(page, { new: true });
  await fillMapping(page, { name: 'Other card', kind: 'card' }, 'card', { submit: false });
  const texts = await page.getByRole('table', { name: 'Preview' }).locator('.raw').evaluateAll((els) => els.map((el) => el.textContent));
  expect(texts).toContain(BAKERY);
});
