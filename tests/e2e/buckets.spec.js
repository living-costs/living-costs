import { test, expect } from '@playwright/test';
import {
  expectNoAxeViolations, trackCspViolations, readStore, expectBesideHeading, failSaves, importFiles,
  expectErrorInDialog,
} from './helpers.js';
import { importedState } from '../unit/helpers/fixture-state.js';
import { seedApp } from './seed.js';
import { applyToState } from '../../src/changes.js';
import { assignBuckets, mergeBuckets } from '../../src/buckets.js';

/** @param {import('@playwright/test').Page} page */
const screenHeading = (page) => page.locator('#screen h2');
/** @param {import('@playwright/test').Page} page */
const search = (page) => page.getByLabel('Search buckets');
/** @param {import('@playwright/test').Page} page */
/** One of the Show buttons: All, Uncategorised or Suggested (whose name ends with its count). */
const show = (page, name) => page.getByRole('group', { name: 'Show' }).getByRole('button', { name: new RegExp(`^${name}`) });
/** The name button of a bucket in the list. */
const nameButton = (page, name) => page.getByRole('button', { name, exact: true });
/** The list row of a bucket, found by its name button. */
const row = (page, name) => page.getByRole('row').filter({ has: nameButton(page, name) });
/** A row's Total cell. */
const total = (page, name) => row(page, name).locator('td.total');
/** A row's Category select. */
const category = (page, name) => page.getByLabel(`Category for ${name}`, { exact: true });
/** @param {import('@playwright/test').Page} page */
const mergeDialog = (page) => page.getByRole('dialog', { name: 'Merge buckets' });

const MERGE_WARNING = "These 2 buckets will become one. You can't undo this. You can split the bucket later, but you may need to recategorise.";

/**
 * "-£12.00" to -1200.
 * @param {string} text
 * @returns {number}
 */
const minor = (text) => {
  const digits = Number(text.replace(/[^\d]/g, ''));
  return text.trim().startsWith('-') ? -digits : digits;
};

/**
 * -1200 to "-£12.00".
 * @param {number} n
 * @returns {string}
 */
const pounds = (n) => `${n < 0 ? '-' : ''}£${(Math.abs(n) / 100).toFixed(2)}`;

async function openBuckets(page) {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Buckets' }).click();
  await expect(screenHeading(page)).toHaveText('Buckets');
}

test.beforeEach(async ({ page }) => {
  await trackCspViolations(page);
  await seedApp(page, await importedState(['bankA', 'card']));
  await openBuckets(page);
});

test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => window.__csp)).toEqual([]);
});

test('category choices are in name order, with no category last', async ({ page }) => {
  const names = (await readStore(page, 'categories')).map((c) => c.name)
    .sort((a, b) => a.localeCompare(b, 'en-GB', { sensitivity: 'base' }));
  await expect(category(page, 'Market Stall').locator('option')).toHaveText([...names, 'Choose a category']);
  // With one chosen, the last choice takes it away again.
  await category(page, 'Market Stall').selectOption({ label: 'Groceries' });
  await expect(category(page, 'Market Stall').locator('option')).toHaveText([...names, '(none)']);
});

test('filter and search', async ({ page }) => {
  await expect(page.locator('#buckets-window')).toHaveText(/^Totals for [A-Z][a-z]{2} \d{4}( to [A-Z][a-z]{2} \d{4})?$/);
  const buckets = await readStore(page, 'buckets');
  // One header row plus one row per bucket.
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(buckets.length + 1);
  for (const name of ['Total', 'Name', 'Transactions']) {
    await expect(page.getByRole('columnheader').getByRole('button', { name, exact: true })).toBeVisible();
  }
  // Largest absolute total first by default.
  await expect(page.getByRole('columnheader', { name: 'Total' })).toHaveAttribute('aria-sort', 'descending');

  // Typing keeps focus and text.
  await search(page).pressSequentially('amazon');
  await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue('amazon');
  await expect(nameButton(page, 'Amazon.co.uk')).toBeVisible();
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(2);
  // As the statement has it, too.
  await search(page).fill('AMAZON');
  await expect(nameButton(page, 'Amazon.co.uk')).toBeVisible();

  // All is pressed by default. Show Uncategorised hides categorised buckets.
  await expect(show(page, 'All')).toHaveAttribute('aria-pressed', 'true');
  await search(page).fill('');
  await category(page, 'Market Stall').selectOption({ label: 'Groceries' });
  await expect(category(page, 'Market Stall').locator('option:checked')).toHaveText('Groceries');
  await show(page, 'Uncategorised').click();
  await expect(nameButton(page, 'Market Stall')).toHaveCount(0);
  await expect(nameButton(page, 'Farm Shop')).toBeVisible();
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(buckets.length);
  await expect(show(page, 'Uncategorised')).toHaveAttribute('aria-pressed', 'true');
  await expect(show(page, 'All')).toHaveAttribute('aria-pressed', 'false');
  await expectNoAxeViolations(page);

  // Categorising a row that the filter then hides moves focus to a neighbouring row's select.
  await category(page, 'Farm Shop').focus();
  await category(page, 'Farm Shop').selectOption({ label: 'Groceries' });
  await expect(nameButton(page, 'Farm Shop')).toHaveCount(0);
  await expect(page.locator('#screen :focus')).toHaveAttribute('aria-label', /^(Category|Accept .+) for /);

  // The search and filter survive leaving the screen.
  await search(page).fill('stall');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Accounts' }).click();
  await openBuckets(page);
  await expect(search(page)).toHaveValue('stall');
  await expect(show(page, 'Uncategorised')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('No buckets match.')).toBeVisible();
});

test('sorting', async ({ page }) => {
  const names = () => page.getByRole('table').getByRole('rowheader').allTextContents();
  const byName = page.getByRole('columnheader', { name: 'Name' });
  await byName.getByRole('button').click();
  await expect(byName).toHaveAttribute('aria-sort', 'ascending');
  await expect(page.getByRole('columnheader', { name: 'Total' })).not.toHaveAttribute('aria-sort');
  await expect(byName.getByRole('button')).toBeFocused();
  const asc = await names();
  expect(asc).toEqual([...asc].sort((a, b) => a.localeCompare(b)));
  await byName.getByRole('button').click();
  await expect(byName).toHaveAttribute('aria-sort', 'descending');
  expect(await names()).toEqual([...asc].reverse());

  const byCount = page.getByRole('columnheader', { name: 'Transactions' });
  await byCount.getByRole('button').click();
  await expect(byCount).toHaveAttribute('aria-sort', 'descending');
  const counts = (await page.locator('td.count').allTextContents()).map(Number);
  expect(counts).toEqual([...counts].sort((a, b) => b - a));
});

test('changing a category saves it and keeps focus', async ({ page }) => {
  const select = category(page, 'Farm Shop');
  await select.focus();
  await select.selectOption({ label: 'Groceries' });
  await expect(category(page, 'Farm Shop').locator('option:checked')).toHaveText('Groceries');
  await expect(category(page, 'Farm Shop')).toBeFocused();
  const groceries = (await readStore(page, 'categories')).find((c) => c.name === 'Groceries');
  const farm = () => readStore(page, 'buckets').then((bs) => bs.find((b) => b.displayName === 'FARM SHOP'));
  expect((await farm()).categoryId).toBe(groceries.id);

  await category(page, 'Farm Shop').selectOption({ label: '(none)' });
  await expect(category(page, 'Farm Shop').locator('option:checked')).toHaveText('Choose a category');
  await expect(category(page, 'Farm Shop')).toBeFocused();
  await expect.poll(async () => 'categoryId' in (await farm())).toBe(false);
});

test('two quick category changes save the second', async ({ page }) => {
  // As Chrome's type-ahead can: a second change while the first is still saving.
  await category(page, 'Farm Shop').evaluate((el) => {
    const select = /** @type {HTMLSelectElement} */ (el);
    for (const label of ['Groceries', 'Eating out']) {
      select.value = [...select.options].find((o) => o.text === label)?.value ?? '';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
  const eating = (await readStore(page, 'categories')).find((c) => c.name === 'Eating out');
  const farm = () => readStore(page, 'buckets').then((bs) => bs.find((b) => b.displayName === 'FARM SHOP'));
  await expect.poll(async () => (await farm()).categoryId).toBe(eating.id);
  await expect(category(page, 'Farm Shop').locator('option:checked')).toHaveText('Eating out');
});

test('the merge bar shows once something is ticked', async ({ page }) => {
  const merge = page.getByRole('button', { name: 'Merge…' });
  const clear = page.getByRole('button', { name: 'Clear', exact: true });
  const status = page.locator('#buckets-selected');
  await expect(status).toHaveText('');
  await expect(merge).toHaveCount(0);
  await expect(clear).toHaveCount(0);
  // The same live region throughout, so a change in it is announced.
  await status.evaluate((el) => { /** @type {any} */ (window).__status = el; });
  await page.getByLabel('Select Market Stall').check();
  await expect(status).toHaveText('1 bucket selected');
  await expect(merge).toBeDisabled();
  await page.getByLabel('Select Farm Shop').check();
  await expect(status).toHaveText('2 buckets selected');
  await expect(merge).toBeEnabled();
  await expect(page.getByLabel('Select Farm Shop')).toBeFocused();
  expect(await status.evaluate((el) => el === /** @type {any} */ (window).__status)).toBe(true);
  await expectNoAxeViolations(page);
  await clear.click();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(0);
  await expect(merge).toHaveCount(0);
  await expect(status).toHaveText('');
  await expect(search(page)).toBeFocused();
});

test('ticking a bucket moves no row, and the merge bar stays in view without covering focus', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  const boxes = page.getByRole('checkbox');
  const top = async (i) => (await boxes.nth(i).boundingBox())?.y;
  await boxes.first().scrollIntoViewIfNeeded();
  const before = await top(1);
  await boxes.first().check();
  const bar = page.locator('.merge-bar');
  await expect(bar).toBeInViewport({ ratio: 1 });
  expect(await top(1)).toBe(before);
  // Tab through a windowful of rows: none is hidden behind the bar.
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const clear = await page.evaluate(() => {
      const el = /** @type {HTMLElement} */ (document.activeElement);
      const b = /** @type {HTMLElement} */ (document.querySelector('.merge-bar'));
      return b.contains(el) || !el.closest('#screen') || el.getBoundingClientRect().bottom <= b.getBoundingClientRect().top;
    });
    expect(clear, `tab ${i + 1}`).toBe(true);
  }
  await expect(bar).toBeInViewport({ ratio: 1 });
});

test('merge', async ({ page }) => {
  const merge = page.getByRole('button', { name: 'Merge…' });
  await expect(merge).toHaveCount(0);
  const before = minor(await total(page, 'Market Stall').textContent()) + minor(await total(page, 'Farm Shop').textContent());
  expect(before).not.toBe(0);
  await category(page, 'Market Stall').selectOption({ label: 'Groceries' });
  await expect(category(page, 'Market Stall').locator('option:checked')).toHaveText('Groceries');

  await page.getByLabel('Select Market Stall').check();
  await expect(merge).toBeDisabled();
  await page.getByLabel('Select Farm Shop').check();
  await expect(merge).toBeEnabled();
  await merge.click();

  const dialog = mergeDialog(page);
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleDescription(MERGE_WARNING);
  const names = dialog.getByRole('group', { name: 'Name to keep' });
  await expect(names.getByRole('radio')).toHaveCount(2);
  const cat = dialog.getByLabel('Category', { exact: true });
  await expect(cat.locator('option')).toHaveText(['Groceries', 'None']);
  await expect(cat.locator('option:checked')).toHaveText('Groceries');
  await expectNoAxeViolations(page);

  // Focus starts on Cancel, so Enter merges nothing.
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  const stored = await readStore(page, 'buckets');
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(merge).toBeFocused();
  expect(await readStore(page, 'buckets')).toEqual(stored);
  await merge.click();

  // Escape cancels and returns focus.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(merge).toBeFocused();
  await merge.click();

  await names.getByRole('radio', { name: 'Farm Shop' }).check();
  await cat.selectOption({ label: 'Groceries' });
  await dialog.getByRole('button', { name: 'Merge', exact: true }).click();
  await expect(dialog).toHaveCount(0);

  await expect(nameButton(page, 'Market Stall')).toHaveCount(0);
  await expect(row(page, 'Farm Shop')).toHaveCount(1);
  await expect(total(page, 'Farm Shop')).toHaveText(pounds(before));
  await expect(category(page, 'Farm Shop').locator('option:checked')).toHaveText('Groceries');
  await expect(merge).toHaveCount(0);
  await expect(nameButton(page, 'Farm Shop')).toBeFocused();

  const buckets = await readStore(page, 'buckets');
  const groceries = (await readStore(page, 'categories')).find((c) => c.name === 'Groceries');
  const farm = buckets.filter((b) => b.displayName === 'FARM SHOP');
  expect(farm).toHaveLength(1);
  expect(farm[0].categoryId).toBe(groceries.id);
  expect(farm[0].keys).toEqual(expect.arrayContaining(['FARM SHOP', 'MARKET STALL']));
  expect(buckets.some((b) => b.displayName === 'MARKET STALL')).toBe(false);
});

test('a failed merge says so in the dialog', async ({ page }) => {
  const before = await readStore(page, 'buckets');
  await page.getByLabel('Select Market Stall').check();
  await page.getByLabel('Select Farm Shop').check();
  await page.getByRole('button', { name: 'Merge…' }).click();
  const dialog = mergeDialog(page);
  const merge = dialog.getByRole('button', { name: 'Merge', exact: true });
  const cancel = dialog.getByRole('button', { name: 'Cancel' });
  await failSaves(page);
  await merge.click();
  await expectErrorInDialog(page, dialog);
  await expect(cancel).toBeFocused();

  // Another error with the dialog still open replaces the first.
  await page.evaluate(() => { Promise.reject(new Error('Something else failed.')); });
  await expect(dialog.getByRole('alert')).toContainText('Something else failed.');
  await expect(page.getByRole('alert')).toHaveCount(1);

  // Failing again, on a narrow and short window where the dialog has to scroll.
  await page.setViewportSize({ width: 320, height: 400 });
  await merge.click();
  await expect(dialog.getByRole('alert')).toContainText('Saving is turned off for this test.');
  await expectErrorInDialog(page, dialog);
  expect(await dialog.evaluate((el) => [el.scrollWidth - el.clientWidth,
    document.documentElement.scrollWidth - document.documentElement.clientWidth])).toEqual([0, 0]);
  // The buttons are still reached by keyboard, without leaving the dialog.
  await expect(cancel).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(merge).toBeFocused();
  await expect(merge).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Tab');
  await expect(cancel).toBeFocused();
  await expect(cancel).toBeInViewport({ ratio: 1 });

  await cancel.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await readStore(page, 'buckets')).toEqual(before);
});

test('drill in', async ({ page }) => {
  await nameButton(page, 'Amazon.co.uk').click();
  await expect(page.getByRole('heading', { name: 'Amazon.co.uk', level: 3 })).toBeFocused();
  await expectBesideHeading(page.getByRole('heading', { name: 'Amazon.co.uk', level: 3 }),
    page.getByRole('button', { name: 'Back to buckets' }));
  // The bucket is fixed, so there is no Bucket filter.
  await expect(page.getByLabel('Bucket', { exact: true })).toHaveCount(0);
  const txnSearch = page.getByLabel('Search transactions');
  await txnSearch.fill('24/09');
  await expect(page.getByRole('row').nth(1)).toContainText('£60.69');
  await expect(page.getByRole('row').nth(1)).toContainText('24/09/2026');
  // Only this bucket's rows.
  for (const text of await page.locator('td .raw').allTextContents()) expect(text).toMatch(/^AMAZON\.CO\.UK/);
  await expectNoAxeViolations(page);

  // A change made here redraws the screen and stays in the bucket.
  const countsAs = page.getByLabel('Counts as for AMAZON.CO.UK*115GL077M on 24/09/2026');
  await countsAs.focus();
  await countsAs.selectOption({ label: 'Gifts' });
  await expect(page.getByRole('heading', { name: 'Amazon.co.uk', level: 3 })).toBeVisible();
  await expect(page.getByRole('row').nth(1).locator('.source')).toHaveText('Moved by you, bucket is uncategorised');
  await expect(countsAs).toBeFocused();
  await expect(txnSearch).toHaveValue('24/09');

  await page.getByRole('button', { name: 'Back to buckets' }).click();
  await expect(search(page)).toBeVisible();
  await expect(nameButton(page, 'Amazon.co.uk')).toBeFocused();
});

test('the Buckets nav button returns to the list', async ({ page }) => {
  const nav = page.getByRole('navigation', { name: 'Main' });
  const drilled = page.getByRole('heading', { name: 'Amazon.co.uk', level: 3 });
  await nameButton(page, 'Amazon.co.uk').click();
  await expect(drilled).toBeVisible();
  await nav.getByRole('button', { name: 'Buckets' }).click();
  await expect(drilled).toHaveCount(0);
  await expect(search(page)).toBeVisible();

  // Leaving the screen and coming back also lands on the list.
  await nameButton(page, 'Amazon.co.uk').click();
  await expect(drilled).toBeVisible();
  await nav.getByRole('button', { name: 'Accounts' }).click();
  await openBuckets(page);
  await expect(drilled).toHaveCount(0);
  await expect(search(page)).toBeVisible();
});

/** Whether the current history entry is the one an open bucket adds. */
const onSubviewEntry = (page) => page.evaluate(() => history.state?.livingCostsSubview === true);

test('browser back closes the bucket, as Back to buckets does', async ({ page }) => {
  const drilled = page.getByRole('heading', { name: 'Amazon.co.uk', level: 3 });
  const url = page.url();
  await nameButton(page, 'Amazon.co.uk').click();
  await expect(drilled).toBeFocused();
  expect(await onSubviewEntry(page)).toBe(true);
  await page.goBack();
  await expect(drilled).toHaveCount(0);
  await expect(nameButton(page, 'Amazon.co.uk')).toBeFocused();
  expect(page.url()).toBe(url);
  expect(await onSubviewEntry(page)).toBe(false);

  // Browser forward does not reopen it, and leaves no entry behind for back to waste.
  await page.goForward();
  await expect.poll(() => onSubviewEntry(page)).toBe(false);
  await expect(drilled).toHaveCount(0);
  await expect(search(page)).toBeVisible();

  // Back to buckets goes through history too, so opening and closing again does not grow it.
  await nameButton(page, 'Amazon.co.uk').click();
  await page.getByRole('button', { name: 'Back to buckets' }).click();
  await expect(nameButton(page, 'Amazon.co.uk')).toBeFocused();
  const length = await page.evaluate(() => history.length);
  await nameButton(page, 'Amazon.co.uk').click();
  await page.getByRole('button', { name: 'Back to buckets' }).click();
  await expect(nameButton(page, 'Amazon.co.uk')).toBeFocused();
  expect(await page.evaluate(() => history.length)).toBe(length);
  expect(await onSubviewEntry(page)).toBe(false);
});

test('leaving a bucket through the nav removes its history entry', async ({ page }) => {
  const drilled = page.getByRole('heading', { name: 'Amazon.co.uk', level: 3 });
  await nameButton(page, 'Amazon.co.uk').click();
  await expect(drilled).toBeVisible();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Accounts' }).click();
  await expect(screenHeading(page)).toHaveText('Accounts');
  await expect.poll(() => onSubviewEntry(page)).toBe(false);
  // The screen did not change when the entry went.
  await expect(screenHeading(page)).toHaveText('Accounts');
});

test('a reload with a bucket open leaves no entry behind', async ({ page }) => {
  await nameButton(page, 'Amazon.co.uk').click();
  await expect(page.getByRole('heading', { name: 'Amazon.co.uk', level: 3 })).toBeVisible();
  await page.reload();
  await expect(screenHeading(page)).toBeVisible();
  await expect.poll(() => onSubviewEntry(page)).toBe(false);
});

test('a bucket with several currencies is never added across them', async ({ page }) => {
  // Make one FARM SHOP row euros, so the bucket spans two currencies.
  const farm = (await readStore(page, 'buckets')).find((b) => b.displayName === 'FARM SHOP');
  const txn = (await readStore(page, 'transactions')).find((t) => t.bucketId === farm.id);
  await page.evaluate((t) => new Promise((resolve, reject) => {
    const req = indexedDB.open('living-costs');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('transactions', 'readwrite');
      tx.objectStore('transactions').put({ ...t, currency: 'EUR' });
      tx.oncomplete = () => { db.close(); resolve(undefined); };
      tx.onerror = () => reject(tx.error);
    };
  }), txn);
  await page.reload();
  await openBuckets(page);

  await expect(total(page, 'Farm Shop')).toHaveText('Several currencies');
  // After every single-currency bucket, in either direction.
  const names = page.getByRole('table').getByRole('rowheader');
  await expect(names.last()).toHaveText('Farm Shop');
  await page.getByRole('columnheader', { name: 'Total' }).getByRole('button').click();
  await expect(page.getByRole('columnheader', { name: 'Total' })).toHaveAttribute('aria-sort', 'ascending');
  await expect(names.last()).toHaveText('Farm Shop');

  // Not the default name to keep, although its rows add up to more.
  await page.getByLabel('Select Farm Shop').check();
  await page.getByLabel('Select Market Stall').check();
  await page.getByRole('button', { name: 'Merge…' }).click();
  await expect(mergeDialog(page).getByRole('radio', { name: 'Market Stall' })).toBeChecked();
});

/** Open a bucket and press Rename. */
async function startRename(page, name) {
  await nameButton(page, name).click();
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  const box = page.getByLabel(`New name for ${name}`);
  await expect(box).toBeFocused();
  await expect(box).toHaveValue(name);
  return box;
}
const bucketHeading = (page, name) => page.getByRole('heading', { name, exact: true, level: 3 });
const renameButton = (page) => page.getByRole('button', { name: 'Rename', exact: true });
const withKey = async (page, key) => (await readStore(page, 'buckets')).filter((b) => b.keys.includes(key));

test('rename a bucket', async ({ page }) => {
  const [before] = await withKey(page, 'MARKET STALL');
  const box = await startRename(page, 'Market Stall');
  await expect(bucketHeading(page, 'Market Stall')).toBeVisible();
  await box.fill('Saturday market');
  await box.press('Enter');
  await expect(bucketHeading(page, 'Saturday market')).toBeVisible();
  await expect(box).toHaveCount(0);
  await expect(renameButton(page)).toBeFocused();
  await expectBesideHeading(bucketHeading(page, 'Saturday market'), page.getByRole('button', { name: 'Back to buckets' }));
  await page.getByRole('button', { name: 'Back to buckets' }).click();
  await expect(nameButton(page, 'Saturday market')).toBeFocused();
  await search(page).fill('market stall');
  await expect(nameButton(page, 'Saturday market')).toBeVisible();
  expect(await withKey(page, 'MARKET STALL')).toEqual([{ ...before, displayName: 'Saturday market', ownName: true }]);
});

test('rename errors and cancel', async ({ page }) => {
  const before = await readStore(page, 'buckets');
  const box = await startRename(page, 'Market Stall');
  await box.fill('  ');
  await box.press('Enter');
  await expect(box).toHaveAccessibleDescription('Enter a bucket name.');
  await expect(box).toHaveAttribute('aria-invalid', 'true');
  await expect(box).toBeFocused();
  await expectNoAxeViolations(page);
  await box.press('Escape');
  await expect(box).toHaveCount(0);
  await expect(renameButton(page)).toBeFocused();
  await renameButton(page).click();
  await expect(box).toHaveValue('Market Stall');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(renameButton(page)).toBeFocused();
  expect(await readStore(page, 'buckets')).toEqual(before);
});

test("a typed name keeps its capitals, though it is the bank's own text, after a merge too", async ({ page }) => {
  const box = await startRename(page, 'Market Stall');
  await box.fill('MARKET STALL');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(bucketHeading(page, 'MARKET STALL')).toBeVisible();
  await page.reload();
  await openBuckets(page);
  await page.getByLabel('Select MARKET STALL').check();
  await page.getByLabel('Select Farm Shop').check();
  await page.getByRole('button', { name: 'Merge…' }).click();
  await mergeDialog(page).getByRole('radio', { name: 'MARKET STALL', exact: true }).check();
  await mergeDialog(page).getByRole('button', { name: 'Merge', exact: true }).click();
  await expect(nameButton(page, 'MARKET STALL')).toBeFocused();
});

test('saving an unchanged name stores nothing', async ({ page }) => {
  const before = await readStore(page, 'buckets');
  const box = await startRename(page, 'Market Stall');
  // Any save would fail, and say so.
  await failSaves(page);
  await box.press('Enter');
  await expect(box).toHaveCount(0);
  await expect(renameButton(page)).toBeFocused();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await readStore(page, 'buckets')).toEqual(before);
});

test('a rename left open is gone in the next bucket', async ({ page }) => {
  await startRename(page, 'Market Stall');
  await page.getByRole('button', { name: 'Back to buckets' }).click();
  await nameButton(page, 'Farm Shop').click();
  await expect(bucketHeading(page, 'Farm Shop')).toBeVisible();
  await expect(renameButton(page)).toBeVisible();
  await expect(page.getByLabel(/^New name for/)).toHaveCount(0);
});

test('imports follow a renamed bucket', async ({ page }) => {
  const [before] = await withKey(page, 'TESCO STORES');
  const box = await startRename(page, 'Tesco Stores');
  await box.fill('Big shop');
  await box.press('Enter');
  await expect(bucketHeading(page, 'Big shop')).toBeVisible();
  await importFiles(page, {
    files: ['bank-a-current-2026-10-reexport.csv'], account: { existing: 'Bank A current' }, review: 'both',
  });
  const after = await withKey(page, 'TESCO STORES');
  expect(after.map((b) => [b.id, b.displayName])).toEqual([[before.id, 'Big shop']]);
});

test('a failed rename keeps what was typed', async ({ page }) => {
  const box = await startRename(page, 'Market Stall');
  await box.fill('Saturday market');
  await failSaves(page);
  await box.press('Enter');
  await expect(page.getByText('Saving is turned off for this test.')).toHaveCount(1);
  await expect(box).toHaveValue('Saturday market');
  await expect(bucketHeading(page, 'Market Stall')).toBeVisible();
});

/**
 * Start again with Farm Shop merged into Market Stall, in Groceries unless `category` is null, and
 * open it.
 */
async function openMerged(page, { category: categoryName = 'Groceries', texts = [] } = {}) {
  const state = await importedState(['bankA', 'card']);
  const extra = texts.map((rawText, i) => ({
    ...state.transactions[0], id: `extra${i}`, fingerprint: `extra${i}`, rawText, rawType: undefined, bucketId: undefined,
  }));
  applyToState(state, assignBuckets(state, extra));
  const find = (key) => state.buckets.find((b) => b.keys.includes(key));
  const keep = find('MARKET STALL');
  const ids = [...new Set([find('FARM SHOP'), ...extra.map((t) => state.buckets.find((b) => b.exampleRawTexts.includes(t.rawText)))].map((b) => b.id))];
  applyToState(state, mergeBuckets(state, keep.id, ids, {
    displayName: keep.displayName, categoryId: state.categories.find((c) => c.name === categoryName)?.id,
  }));
  await seedApp(page, state);
  await openBuckets(page);
  const mergedTotal = minor(await total(page, 'Market Stall').textContent());
  await nameButton(page, 'Market Stall').click();
  await expect(bucketHeading(page, 'Market Stall')).toBeVisible();
  return { state, mergedTotal, keepId: keep.id };
}
const splitOpener = (page) => page.getByRole('button', { name: 'Split bucket…' });
const splitDialog = (page) => page.getByRole('dialog', { name: 'Split bucket' });
const splitButton = (page) => splitDialog(page).getByRole('button', { name: 'Split', exact: true });

test('split a merged bucket', async ({ page }) => {
  const { state, mergedTotal, keepId } = await openMerged(page);
  await splitOpener(page).click();
  const dialog = splitDialog(page);
  await expect(dialog).toHaveAccessibleDescription('Choose what to move to a new bucket.');
  await expect(dialog).toContainText('Both buckets stay in Groceries. Change either on the Buckets screen.');
  const count = (text) => state.transactions.filter((t) => t.bucketId === keepId && t.rawText.includes(text)).length;
  const farm = dialog.getByRole('checkbox', { name: `Farm Shop ${count('FARM SHOP')} transactions`, exact: true });
  await expect(farm).not.toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: `Market Stall ${count('MARKET STALL')} transactions`, exact: true })).not.toBeChecked();
  await expectNoAxeViolations(page);
  await farm.check();
  await splitButton(page).click();

  await expect(dialog).toHaveCount(0);
  await expect(nameButton(page, 'Farm Shop')).toBeFocused();
  for (const name of ['Farm Shop', 'Market Stall']) {
    await expect(category(page, name).locator('option:checked')).toHaveText('Groceries');
  }
  expect(minor(await total(page, 'Farm Shop').textContent()) + minor(await total(page, 'Market Stall').textContent())).toBe(mergedTotal);
  // The opened bucket's history entry goes with it.
  await expect.poll(() => page.evaluate(() => history.state?.livingCostsSubview === true)).toBe(false);
  await category(page, 'Farm Shop').selectOption({ label: 'Gifts' });
  await expect(category(page, 'Farm Shop').locator('option:checked')).toHaveText('Gifts');
  await expect(category(page, 'Market Stall').locator('option:checked')).toHaveText('Groceries');
  // One description each, so neither can be split again.
  await nameButton(page, 'Market Stall').click();
  await expect(renameButton(page)).toBeVisible();
  await expect(splitOpener(page)).toHaveCount(0);
});

test('a split needs one ticked and one left', async ({ page }) => {
  await openMerged(page);
  const before = await readStore(page, 'buckets');
  await splitOpener(page).click();
  const boxes = splitDialog(page).getByRole('checkbox');
  const group = splitDialog(page).getByRole('group');
  const error = 'Choose at least one, and leave at least one.';
  await splitButton(page).click();
  await expect(group).toHaveAccessibleDescription(error);
  await expect(boxes.first()).toBeFocused();
  await expectNoAxeViolations(page);
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await splitButton(page).click();
  await expect(group).toHaveAccessibleDescription(error);
  await expect(boxes.first()).toBeFocused();
  await expect(boxes.nth(1)).toBeChecked();
  expect(await readStore(page, 'buckets')).toEqual(before);
});

test('cancelling a split changes nothing', async ({ page }) => {
  await openMerged(page);
  const before = await readStore(page, 'buckets');
  for (const cancel of [() => page.keyboard.press('Escape'), () => splitDialog(page).getByRole('button', { name: 'Cancel' }).click()]) {
    await splitOpener(page).click();
    await expect(splitDialog(page).getByRole('checkbox').first()).not.toBeChecked();
    await splitDialog(page).getByRole('checkbox').first().check();
    await cancel();
    await expect(splitDialog(page)).toHaveCount(0);
    await expect(splitOpener(page)).toBeFocused();
  }
  expect(await readStore(page, 'buckets')).toEqual(before);
});

for (const { query, kept } of [{ query: 'market stall', kept: false }, { query: 'a', kept: true }]) {
  test(`a split ${kept ? 'keeps a search that shows' : 'clears a search that would hide'} the new bucket`, async ({ page }) => {
    await openMerged(page);
    await page.getByRole('button', { name: 'Back to buckets' }).click();
    await search(page).fill(query);
    await nameButton(page, 'Market Stall').click();
    await splitOpener(page).click();
    await splitDialog(page).getByRole('checkbox', { name: /^Farm Shop/ }).check();
    await splitButton(page).click();
    await expect(nameButton(page, 'Farm Shop')).toBeFocused();
    await expect(search(page)).toHaveValue(kept ? query : '');
  });
}

test('descriptions shown the same are told apart', async ({ page }) => {
  await openMerged(page, { texts: ['EXAMPLE BAKERY', 'EXAMPLE BAKERY'.padEnd(22) + 'EXAMPLE BAKERY'] });
  await splitOpener(page).click();
  await expect(splitDialog(page).getByRole('checkbox', { name: 'EXAMPLE BAKERY 1 transaction', exact: true })).toHaveCount(1);
  await expect(splitDialog(page).getByRole('checkbox', { name: 'EXAMPLE BAKERY EXAMPLE BAKERY 1 transaction', exact: true })).toHaveCount(1);
});

test('an uncategorised bucket has no category line', async ({ page }) => {
  await openMerged(page, { category: null });
  await splitOpener(page).click();
  await expect(splitDialog(page).getByRole('checkbox')).toHaveCount(2);
  await expect(splitDialog(page)).not.toContainText('Both buckets stay');
});

test('a failed split keeps the ticks', async ({ page }) => {
  await openMerged(page);
  const before = await readStore(page, 'buckets');
  await splitOpener(page).click();
  const farm = splitDialog(page).getByRole('checkbox', { name: /^Farm Shop/ });
  await farm.check();
  await failSaves(page);
  await splitButton(page).click();
  await expect(page.getByText('Saving is turned off for this test.')).toHaveCount(1);
  await expect(splitDialog(page)).toBeVisible();
  await expect(farm).toBeChecked();
  await expectErrorInDialog(page, splitDialog(page));
  await expect(bucketHeading(page, 'Market Stall')).toBeVisible();
  expect(await readStore(page, 'buckets')).toEqual(before);
});

test('Split bucket is not offered while renaming, so a typed name is not lost', async ({ page }) => {
  await openMerged(page);
  await renameButton(page).click();
  await expect(page.getByLabel('New name for Market Stall')).toBeFocused();
  await expect(splitOpener(page)).toHaveCount(0);
  // The form is clear of the search below it.
  const form = await page.locator('form.inline-form').boundingBox();
  const below = await page.getByLabel('Search transactions').boundingBox();
  expect(below.y - (form.y + form.height)).toBeGreaterThanOrEqual(12);
  await page.keyboard.press('Escape');
  await expect(splitOpener(page)).toBeVisible();
});
