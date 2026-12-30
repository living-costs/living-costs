// The dot on the Backup button: when this browser holds changes that aren't in a backup.
/** @import {Page} from '@playwright/test' */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  trackCspViolations, importFiles, openScreen, readStore, withExtraDefaults, FIXTURE_ACCOUNTS,
} from './helpers.js';

const SCREENS = [
  'Help', 'Typical month', 'Categorise', 'Buckets', 'Transactions', 'Transfers', 'Categories', 'Accounts', 'Backup',
];

/** Init script: no file picker, so saving falls back to a download. */
const noPicker = () => { delete (/** @type {any} */ (window)).showSaveFilePicker; };

/** @param {Page} page */
const heading = (page) => page.locator('#screen h2');
/** @param {Page} page */
const saveButton = (page) => page.getByRole('button', { name: 'Save backup', exact: true });
/** @param {Page} page */
const settingsRow = async (page) => (await readStore(page, 'settings'))[0];
/** The stored flag. @param {Page} page */
const flag = async (page) => (await settingsRow(page)).unbackedChanges;

/** @param {Page} page */
async function firstVisit(page) {
  await page.goto('./');
  await expect(heading(page)).toHaveText('Help');
}

/** Change Insurance's budget type on Categories, and wait until it is stored. @param {Page} page @param {string} [label] */
async function changeInsurance(page, label = 'Variable') {
  await openScreen(page, 'Categories');
  await page.getByLabel('Budget type for Insurance').selectOption({ label });
  await expect.poll(async () => (await readStore(page, 'categories')).find((c) => c.name === 'Insurance')?.budgetType)
    .toBe(label.toLowerCase());
}

/** Save a backup through the download fallback. @param {Page} page */
async function saveBackup(page) {
  await openScreen(page, 'Backup');
  const [download] = await Promise.all([page.waitForEvent('download'), saveButton(page).click()]);
  await expect(page.getByRole('status')).toHaveText('Backup saved.');
  return download;
}

test.beforeEach(async ({ page }) => { await trackCspViolations(page); });
test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => /** @type {any} */ (window).__csp)).toEqual([]);
});

test('browsing and dismissing never count as changes', async ({ page }) => {
  await firstVisit(page);
  expect(await flag(page)).toBeUndefined();
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect.poll(async () => (await settingsRow(page)).helpDismissed).toBe(true);
  for (const name of SCREENS) await openScreen(page, name);
  expect(await flag(page)).toBeUndefined();
});

for (const { button, want } of [{ button: 'Dismiss', want: undefined }, { button: 'Add', want: true }]) {
  test(`the suggested categories notice: ${button} ${want ? 'counts' : "doesn't count"}`, async ({ page }) => {
    await firstVisit(page);
    await withExtraDefaults(page, [{ id: 'pets', name: 'Pets', kind: 'spend', budgetType: 'variable' }]);
    await page.reload();
    await page.locator('#defaults-notice').getByRole('button', { name: button }).click();
    await expect.poll(async () => (await settingsRow(page)).offeredDefaultIds.includes('pets')).toBe(true);
    expect(await flag(page)).toBe(want);
  });
}

test('importing, backing up and undoing an import', async ({ page }) => {
  await page.addInitScript(noPicker);
  await firstVisit(page);
  await importFiles(page, { files: ['card.csv'], account: FIXTURE_ACCOUNTS.card });
  await expect.poll(() => flag(page)).toBe(true);
  await page.reload();
  await expect(heading(page)).toBeVisible();
  expect(await flag(page)).toBe(true);

  const download = await saveBackup(page);
  await expect.poll(() => flag(page)).toBe(false);
  expect(fs.readFileSync(await download.path(), 'utf8')).not.toContain('unbackedChanges');

  page.on('dialog', (dialog) => dialog.accept());
  await openScreen(page, 'Accounts');
  await page.getByRole('button', { name: 'Undo card.csv' }).click();
  await expect.poll(async () => (await readStore(page, 'transactions')).length).toBe(0);
  expect(await flag(page)).toBe(true);
});

test('a cancelled save keeps the flag', async ({ page }) => {
  await page.addInitScript(() => {
    const w = /** @type {any} */ (window);
    w.__calls = 0;
    w.showSaveFilePicker = async () => {
      w.__calls++;
      throw new DOMException('The user aborted a request.', 'AbortError');
    };
  });
  await firstVisit(page);
  await changeInsurance(page);
  await openScreen(page, 'Backup');
  await saveButton(page).click();
  await expect.poll(() => page.evaluate(() => /** @type {any} */ (window).__calls)).toBe(1);
  await expect(saveButton(page)).toBeEnabled();
  expect(await settingsRow(page)).toMatchObject({ unbackedChanges: true });
  expect((await settingsRow(page)).lastBackupAt).toBeUndefined();
});

test('a change made while the save dialog is open keeps the flag', async ({ page }) => {
  await page.addInitScript(() => {
    const w = /** @type {any} */ (window);
    w.showSaveFilePicker = () => new Promise((resolve) => {
      w.__pick = () => resolve({ createWritable: async () => ({ write: async () => {}, close: async () => {} }) });
    });
  });
  await firstVisit(page);
  await openScreen(page, 'Backup');
  await saveButton(page).click();
  await expect.poll(() => page.evaluate(() => typeof (/** @type {any} */ (window)).__pick)).toBe('function');
  await changeInsurance(page);
  await page.evaluate(() => /** @type {any} */ (window).__pick());
  await expect.poll(async () => (await settingsRow(page)).lastBackupAt).toBeTruthy();
  expect(await flag(page)).toBe(true);
});

test('restore and delete all clear the flag', async ({ page }) => {
  await firstVisit(page);
  page.on('dialog', (dialog) => dialog.accept());
  await changeInsurance(page);
  expect(await flag(page)).toBe(true);
  await openScreen(page, 'Backup');
  await page.getByLabel('Restore from backup', { exact: true })
    .setInputFiles(fileURLToPath(new URL('../fixtures/backups/v4.json', import.meta.url)));
  await expect(page.getByRole('status').filter({ hasText: 'Backup restored.' })).toBeVisible();
  expect(await flag(page)).toBeUndefined();

  await changeInsurance(page);
  expect(await flag(page)).toBe(true);
  await openScreen(page, 'Backup');
  await page.getByRole('button', { name: 'Delete loaded data', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'All data deleted.' })).toBeVisible();
  expect(await flag(page)).toBeUndefined();
});
