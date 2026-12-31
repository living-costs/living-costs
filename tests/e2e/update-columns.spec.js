// Updating an account's saved columns during an import, when the bank changes its CSV format.
/** @import {Page, TestInfo} from '@playwright/test' */
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import {
  expectNoAxeViolations, trackCspViolations, importFiles, pickFiles, chooseAccount, confirmPeriods,
  stepHeading, readStore, importButton, chooseFiles, openScreen, openSection, fillMapping,
} from './helpers.js';

const OLD_HEADER = 'Transaction Date,Transaction Type,Transaction Description,Amount,Balance';
const OLD = `${OLD_HEADER}
27/08/2026,null,TRANSFER FROM SAMPLE,+200.00,1200.00
31/08/2026,null,INTEREST,+1.23,1201.23
05/09/2026,DEB,SAMPLE PLUMBING,-45.50,1155.73
`;
const NEW_HEADER = 'Transaction Date,Transaction Type,Transaction Description,Debit Amount,Credit Amount,Balance';
const OVERLAP = `31/08/2026,,INTEREST,,1.23,1201.23
05/09/2026,DEB,SAMPLE PLUMBING,45.50,,1155.73
`;
const NEW = `${NEW_HEADER}
${OVERLAP}30/09/2026,,INTEREST,,1.25,1156.98
02/10/2026,DEB,SAMPLE GARAGE,80.00,,1076.98
`;
const NEW_AMOUNT = { debit: 'Debit Amount', credit: 'Credit Amount' };

/** @param {TestInfo} testInfo @param {string} name @param {string} text */
function csv(testInfo, name, text) {
  const file = testInfo.outputPath(name);
  fs.writeFileSync(file, text);
  return file;
}

const updateButton = (/** @type {Page} */ page) => page.getByRole('button', { name: 'Update columns', exact: true });
const importAnyway = (/** @type {Page} */ page) => page.getByRole('button', { name: 'Import anyway', exact: true });

/** Pick a file for Savings, as far as the warning that its columns don't match. @param {Page} page @param {string} file */
async function toMismatch(page, file) {
  await pickFiles(page, [file]);
  await chooseAccount(page, { existing: 'Savings' });
  await expect(stepHeading(page, 'Check the account')).toBeVisible();
}

/** Pick a file for Savings and open the Update columns form. @param {Page} page @param {string} file */
async function toUpdate(page, file) {
  await toMismatch(page, file);
  await updateButton(page).click();
  await expect(stepHeading(page, 'Update columns')).toBeVisible();
}

/** Choose the new debit and credit columns. @param {Page} page */
async function chooseSplit(page) {
  await page.getByRole('radio', { name: 'Separate debit and credit columns' }).check();
  await page.getByLabel('Debit column', { exact: true }).selectOption('Debit Amount');
  await page.getByLabel('Credit column', { exact: true }).selectOption('Credit Amount');
}

/** Choose the new columns and go on to Summary. @param {Page} page */
async function toSummary(page) {
  await chooseSplit(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await confirmPeriods(page);
  await expect(stepHeading(page, 'Summary')).toBeVisible();
}

/** The only stored account. @param {Page} page */
async function storedAccount(page) {
  const accounts = await readStore(page, 'accounts');
  expect(accounts).toHaveLength(1);
  return accounts[0];
}

test.beforeEach(async ({ page }, testInfo) => {
  await trackCspViolations(page);
  await page.goto('./');
  await expect(page.locator('#screen h2')).toHaveText('Help');
  await importFiles(page, {
    files: [csv(testInfo, 'old.csv', OLD)], account: { new: { name: 'Savings', kind: 'bank' }, mapping: 'savings' },
  });
});

test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => window.__csp)).toEqual([]);
});

test("a new format updates the columns and keeps the account's history", async ({ page }, testInfo) => {
  const before = await storedAccount(page);
  const oldRows = await readStore(page, 'transactions');
  expect(oldRows).toHaveLength(3);

  await toMismatch(page, csv(testInfo, 'new.csv', NEW));
  await expect(page.getByText("These columns don't match Savings's saved setup.")).toBeVisible();
  await expect(page.getByText('Missing column: Amount.')).toBeVisible();
  await expect(importAnyway(page)).toHaveCount(0);

  await updateButton(page).click();
  await expect(stepHeading(page, 'Update columns')).toBeFocused();
  for (const label of ['Account name', 'Kind', 'Currency']) {
    await expect(page.getByLabel(label, { exact: true })).toHaveCount(0);
  }
  await expect(page.getByLabel('Date column', { exact: true })).toHaveValue('Transaction Date');
  await expect(page.getByLabel('Description column', { exact: true })).toHaveValue('Transaction Description');
  await expect(page.getByLabel('Type column (optional)', { exact: true })).toHaveValue('Transaction Type');
  await expect(page.getByLabel('Amount column', { exact: true })).toHaveValue('');

  await page.getByRole('button', { name: 'Continue' }).click();
  const errors = page.getByRole('alert');
  await expect(errors).toBeFocused();
  await expect(errors).toContainText('Choose the amount column.');

  await chooseSplit(page);
  const preview = page.getByRole('table', { name: 'Preview' });
  await expect(preview.getByRole('row').filter({ hasText: 'SAMPLE PLUMBING' })).toContainText('-£45.50');
  await expect(preview.getByRole('row').filter({ hasText: '31/08/2026' })).toContainText('£1.23');
  await page.getByRole('button', { name: 'Continue' }).click();
  await confirmPeriods(page);
  await expect(page.getByText('Total: 2 new, 2 already imported, 0 to review')).toBeVisible();
  await importButton(page).click();
  await expect(page.getByText('Imported 2 rows from 1 file into Savings.')).toBeVisible();

  const after = await storedAccount(page);
  expect(after).toEqual({ ...before, mapping: after.mapping });
  expect(after.mapping.amount).toEqual(NEW_AMOUNT);
  const rows = await readStore(page, 'transactions');
  expect(rows).toHaveLength(5);
  for (const old of oldRows) expect(rows).toContainEqual(old);
  const added = rows.filter((r) => !oldRows.some((o) => o.id === r.id));
  expect(added.map((r) => r.amountMinor).sort((a, b) => a - b)).toEqual([-8000, 125]);

  // The next file in the new format goes straight through.
  await pickFiles(page, [csv(testInfo, 'next.csv', `${NEW_HEADER}\n31/10/2026,,INTEREST,,1.26,1078.24\n`)]);
  await expect(page.getByRole('radio', { name: 'Savings (matches these columns)' })).toBeVisible();
  await chooseAccount(page, { existing: 'Savings' });
  await expect(stepHeading(page, 'Covered period')).toBeVisible();
});

test('cancelling an update keeps the old columns', async ({ page }, testInfo) => {
  const before = await storedAccount(page);
  const file = csv(testInfo, 'new.csv', NEW);
  await toUpdate(page, file);
  await toSummary(page);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(chooseFiles(page)).toBeVisible();
  expect(await storedAccount(page)).toEqual(before);
  await toMismatch(page, file);
});

test('new columns can be saved when every row is already imported', async ({ page }, testInfo) => {
  await toUpdate(page, csv(testInfo, 'overlap.csv', `${NEW_HEADER}\n${OVERLAP}`));
  await toSummary(page);
  await expect(page.getByText('Nothing new to import.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Done' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
  await page.getByRole('button', { name: 'Save columns' }).click();
  await expect(page.getByText('Updated the columns for Savings.')).toBeVisible();
  expect((await storedAccount(page)).mapping.amount).toEqual(NEW_AMOUNT);
  expect(await readStore(page, 'batches')).toHaveLength(1);
  expect(await readStore(page, 'transactions')).toHaveLength(3);
});

test('the new columns are saved when the data changed during the update', async ({ page }, testInfo) => {
  await toUpdate(page, csv(testInfo, 'new.csv', NEW));
  await toSummary(page);
  // Dismissing Help saves a setting, which counts as a change.
  await openScreen(page, 'Help');
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByRole('button', { name: 'Got it' })).toHaveCount(0);
  await openScreen(page, 'Accounts');
  await expect(stepHeading(page, 'Summary')).toBeVisible();
  await importButton(page).click();
  await expect(page.getByText('Your data changed, so the summary has been updated.')).toBeVisible();
  await importButton(page).click();
  await expect(page.getByText('Imported 2 rows from 1 file into Savings.')).toBeVisible();
  expect((await storedAccount(page)).mapping.amount).toEqual(NEW_AMOUNT);
  expect(await readStore(page, 'transactions')).toHaveLength(5);
});

test('Import anyway stays when the bank only added a column', async ({ page }, testInfo) => {
  const before = await storedAccount(page);
  await toMismatch(page, csv(testInfo, 'added.csv', `${OLD_HEADER},Notes\n30/09/2026,null,INTEREST,+1.25,1156.98,\n`));
  await expect(updateButton(page)).toBeVisible();
  await expect(page.getByText('Missing column')).toHaveCount(0);
  await importAnyway(page).click();
  await confirmPeriods(page);
  await importButton(page).click();
  await expect(page.getByText('Imported 1 row from 1 file into Savings.')).toBeVisible();
  expect(await storedAccount(page)).toEqual(before);
});

test('a saved column missing from the file is named', async ({ page }, testInfo) => {
  await toUpdate(page, csv(testInfo, 'no-type.csv',
    'Transaction Date,Transaction Description,Amount,Balance\n30/09/2026,INTEREST,+1.25,1156.98\n'));
  await expect(page.getByText('The saved Type column, "Transaction Type", isn\'t in this file.')).toBeVisible();
  await expect(page.getByLabel('Type column (optional)', { exact: true })).toHaveValue('');
  for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
    await page.emulateMedia({ colorScheme });
    await expectNoAxeViolations(page);
  }
});

test("a saved column that appears twice can't be used", async ({ page }, testInfo) => {
  await toMismatch(page, csv(testInfo, 'twice.csv',
    `${OLD_HEADER},Transaction Type\n30/09/2026,null,INTEREST,+1.25,1156.98,DEB\n`));
  await expect(page.getByText('Column appears twice: Transaction Type.')).toBeVisible();
  await expect(importAnyway(page)).toHaveCount(0);
  await updateButton(page).click();
  await expect(page.getByText('The saved Type column, "Transaction Type", appears more than once in this file.')).toBeVisible();
  await expect(page.getByLabel('Type column (optional)', { exact: true })).toHaveValue('');
});

test("an update with no readable rows says the columns weren't saved", async ({ page }, testInfo) => {
  const before = await storedAccount(page);
  await toUpdate(page, csv(testInfo, 'bad.csv', `${NEW_HEADER}\nnot a date,,INTEREST,,1.25,1156.98\n`));
  await chooseSplit(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Skip these rows' }).click();
  await expect(page.getByText("No rows are left to import. The new columns weren't saved.")).toBeVisible();
  await expect(chooseFiles(page)).toBeVisible();
  expect((await storedAccount(page)).mapping).toEqual(before.mapping);
});

test('Update columns works by keyboard and is accessible', async ({ page }, testInfo) => {
  const accessible = async () => {
    for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
      await page.emulateMedia({ colorScheme });
      await expectNoAxeViolations(page);
    }
    const size = page.viewportSize() ?? { width: 1280, height: 720 };
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.setViewportSize(size);
  };
  await toMismatch(page, csv(testInfo, 'new.csv', NEW));
  await accessible();
  // The step's heading has focus, and Update columns is the first control after it.
  await expect(stepHeading(page, 'Check the account')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(updateButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(stepHeading(page, 'Update columns')).toBeFocused();
  await chooseSplit(page);
  await expect(page.getByRole('table', { name: 'Preview' })).toBeVisible();
  await accessible();
});

test('swapped columns can be corrected after undoing the import', async ({ page }, testInfo) => {
  const file = csv(testInfo, 'new.csv', `${NEW_HEADER}\n02/10/2026,DEB,SAMPLE GARAGE,80.00,,1076.98\n`);
  await toUpdate(page, file);
  await page.getByRole('radio', { name: 'Separate debit and credit columns' }).check();
  await page.getByLabel('Debit column', { exact: true }).selectOption('Credit Amount');
  await page.getByLabel('Credit column', { exact: true }).selectOption('Debit Amount');
  await page.getByRole('button', { name: 'Continue' }).click();
  await confirmPeriods(page);
  await importButton(page).click();
  await expect(page.getByText('Imported 1 row from 1 file into Savings.')).toBeVisible();
  const garage = async () => (await readStore(page, 'transactions')).filter((t) => t.rawText === 'SAMPLE GARAGE').map((t) => t.amountMinor);
  expect(await garage()).toEqual([8000]);

  page.on('dialog', (dialog) => dialog.accept());
  await openSection(page, 'Your accounts');
  await page.getByRole('button', { name: 'Undo new.csv' }).click();
  await expect.poll(garage).toEqual([]);

  // The file matches the saved columns now, so there is no warning to update them from.
  await pickFiles(page, [file]);
  await chooseAccount(page, { existing: 'Savings' });
  await expect(stepHeading(page, 'Covered period')).toBeVisible();
  await expectNoAxeViolations(page);
  await updateButton(page).click();
  await expect(stepHeading(page, 'Update columns')).toBeFocused();
  await expect(page.getByLabel('Account name', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Debit column', { exact: true })).toHaveValue('Credit Amount');
  await toSummary(page);
  await importButton(page).click();
  await expect(page.getByText('Imported 1 row from 1 file into Savings.')).toBeVisible();
  expect(await garage()).toEqual([-8000]);
  expect((await storedAccount(page)).mapping.amount).toEqual(NEW_AMOUNT);
});

test('a new account can go back to its columns before importing, with what was entered kept', async ({ page }, testInfo) => {
  const again = csv(testInfo, 'other.csv', `${OLD_HEADER}\n30/09/2026,null,INTEREST,+2.00,102.00\n`);
  const empty = csv(testInfo, 'empty.csv', `${OLD_HEADER}\n`);
  await pickFiles(page, [again, empty]);
  await chooseAccount(page, { new: {} });
  await fillMapping(page, { name: 'Holiday savings', kind: 'bank' }, 'savings');
  await expect(stepHeading(page, 'Covered period')).toBeVisible();
  await updateButton(page).click();
  await expect(stepHeading(page, 'Set up columns')).toBeFocused();
  await expect(page.getByLabel('Account name', { exact: true })).toHaveValue('Holiday savings');
  await expect(page.getByLabel('Amount column', { exact: true })).toHaveValue('Amount');
  await expect(page.getByText('"empty.csv" has no rows to import.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('"empty.csv" has no rows to import.')).toHaveCount(1);
  await confirmPeriods(page);
  await importButton(page).click();
  await expect(page.getByText('Imported 1 row from 1 file into Holiday savings.')).toBeVisible();
  expect((await readStore(page, 'accounts')).map((a) => a.name).sort()).toEqual(['Holiday savings', 'Savings']);
});
