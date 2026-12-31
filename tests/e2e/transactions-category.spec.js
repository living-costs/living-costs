// The Category filter on Transactions, against the full fixture state reached through the real
// UI. One page is set up once and shared, in order, by every test here.
/** @import {Page, BrowserContext} from '@playwright/test' */
import { test, expect } from '@playwright/test';
import { expectNoAxeViolations, trackCspViolations, setupFixtureApp, openScreen, setBucketCategory, failSaves } from './helpers.js';

test.describe.configure({ mode: 'serial' });

/** @type {BrowserContext} */
let context;
/** @type {Page} */
let page;

const categorySelect = () => page.getByLabel('Category', { exact: true });
const bucketSelect = () => page.getByLabel('Bucket', { exact: true });
const rows = () => page.getByRole('region', { name: 'Matching transactions' }).locator('tbody tr');

test.beforeAll(async ({ browser, baseURL }) => {
  // A context of its own: axe needs a page from browser.newContext(), not browser.newPage().
  context = await browser.newContext({ baseURL });
  page = await context.newPage();
  await trackCspViolations(page);
  await setupFixtureApp(page);
});

test.afterAll(async () => {
  expect(await page.evaluate(() => window.__csp)).toEqual([]);
  await context.close();
});

test('the Category select sits between Search and Bucket, with the groups first', async () => {
  await openScreen(page, 'Transactions');
  const labels = await page.locator('#screen [role="search"] label').allInnerTexts();
  const names = labels.map((l) => l.split('\n')[0].trim());
  expect(names.indexOf('Category')).toBe(names.indexOf('Search transactions') + 1);
  expect(names.indexOf('Bucket')).toBe(names.indexOf('Category') + 1);
  const options = await categorySelect().locator('option').allInnerTexts();
  expect(options.slice(0, 3)).toEqual(['All categories', 'Uncategorised', 'By kind: Spend']);
  expect(options).toContain('By type: One-off');
  expect(options).toContain('Groceries');
  await expectNoAxeViolations(page);
});

test('all the filters are on one line at 1280px', async () => {
  await page.setViewportSize({ width: 1280, height: 800 });
  // As in categorise.spec.js: CI has no Avenir Next, and these two have the same widths.
  await page.evaluate(() => { document.documentElement.style.fontFamily = 'Arial, "Liberation Sans"'; });
  const tops = await page.locator('#screen [role="search"]').locator('input, select').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(tops).toHaveLength(5);
  expect(new Set(tops).size).toBe(1);
  // With room to spare, for a slightly wider font.
  const spare = await page.locator('#screen [role="search"]').evaluate((el) => el.getBoundingClientRect().right
    - Math.max(...[...el.querySelectorAll('input, select')].map((c) => c.getBoundingClientRect().right)));
  expect(spare).toBeGreaterThan(40);
  await page.evaluate(() => { document.documentElement.style.fontFamily = ''; });
});

test('Uncategorised shows only uncategorised rows; a kind narrows the Bucket options', async () => {
  await categorySelect().selectOption({ label: 'Uncategorised' });
  await expect(categorySelect()).toBeFocused();
  await expect(rows().first()).toBeVisible();
  const sources = await rows().locator('.source').allTextContents();
  expect(sources.length).toBeGreaterThan(0);
  expect(new Set(sources)).toEqual(new Set(['Uncategorised']));

  await categorySelect().selectOption({ label: 'By kind: Income' });
  await expect(bucketSelect().locator('option', { hasText: 'Example Employer LTD Salary' })).toHaveCount(1);
  await expect(bucketSelect().locator('option', { hasText: 'Tesco Stores' })).toHaveCount(0);
});

test('By kind: Ignore lists a bucket set to Ignore', async () => {
  await openScreen(page, 'Buckets');
  await setBucketCategory(page, 'GAMESHOP', 'Ignore');
  await openScreen(page, 'Transactions');
  await categorySelect().selectOption({ label: 'By kind: Ignore' });
  await expect(rows().first()).toBeVisible();
  await expect(bucketSelect().locator('option', { hasText: 'Gameshop' })).toHaveCount(1);
  await expect(rows().first()).toContainText('GAMESHOP');
  await openScreen(page, 'Buckets');
  await setBucketCategory(page, 'GAMESHOP', 'Entertainment');
  await openScreen(page, 'Transactions');
  await categorySelect().selectOption({ label: 'All categories' });
});

test('a bucket that falls out of the chosen group is cleared', async () => {
  await categorySelect().selectOption({ label: 'All categories' });
  await bucketSelect().selectOption({ label: 'Tesco Stores' });
  await expect(bucketSelect().locator('option:checked')).toHaveText('Tesco Stores');
  await categorySelect().selectOption({ label: 'By kind: Income' });
  await expect(bucketSelect().locator('option:checked')).toHaveText('All buckets');
});

test('the choice survives leaving the screen', async () => {
  await categorySelect().selectOption({ label: 'Groceries' });
  await expect(categorySelect().locator('option:checked')).toHaveText('Groceries');
  await expect(rows().first()).toBeVisible();
  for (const select of await rows().getByRole('combobox', { name: /^Counts as for / }).all()) {
    await expect(select.locator('option:checked')).toHaveText(/Groceries/);
  }
  await openScreen(page, 'Buckets');
  await openScreen(page, 'Transactions');
  await expect(categorySelect().locator('option:checked')).toHaveText('Groceries');
  await categorySelect().selectOption({ label: 'All categories' });
});

test('an opened bucket and an opened view have no Category select', async () => {
  await openScreen(page, 'Buckets');
  await page.getByRole('button', { name: 'Tesco Stores', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tesco Stores', level: 3 })).toBeVisible();
  await expect(page.getByLabel('Search transactions')).toBeVisible();
  await expect(categorySelect()).toHaveCount(0);

  await openScreen(page, 'Typical month');
  await page.locator('#screen dl.summary').getByRole('button', { name: 'Uncategorised', exact: true }).click();
  await expect(page.getByLabel('Search transactions')).toBeVisible();
  await expect(categorySelect()).toHaveCount(0);
});

test('a Counts as change that removes the row leaves focus on a neighbour row', async () => {
  await openScreen(page, 'Transactions');
  await categorySelect().selectOption({ label: 'Uncategorised' });
  await expect(rows().first()).toBeVisible();
  const selects = () => rows().getByRole('combobox', { name: /^Counts as for / });
  const before = await selects().count();
  expect(before).toBeGreaterThan(1);
  const second = await selects().nth(1).getAttribute('aria-label');
  await selects().first().focus();
  await selects().first().selectOption({ label: 'Gifts' });
  await expect(selects()).toHaveCount(before - 1);
  await expect(page.getByLabel(second ?? '', { exact: true })).toBeFocused();
  await categorySelect().selectOption({ label: 'All categories' });
});

/** Split the transaction whose dialog is open: 1p to Gifts and the rest to Groceries. */
async function splitGiftsAndGroceries() {
  const dialog = page.getByRole('dialog', { name: 'Split transaction' });
  const part = (n) => dialog.getByRole('group', { name: `Part ${n}` });
  await part(1).getByLabel('Amount').fill('0.01');
  await part(1).getByLabel('Category').selectOption({ label: 'Gifts' });
  const rest = (await dialog.getByText(/^Remaining: /).textContent() ?? '').replace('Remaining: ', '');
  await part(2).getByLabel('Amount').fill(rest);
  await part(2).getByLabel('Category').selectOption({ label: 'Groceries' });
  await dialog.getByRole('button', { name: 'Save split' }).click();
  await expect(dialog).toHaveCount(0);
}

test('a split that removes the row leaves focus on a neighbour row', async () => {
  await categorySelect().selectOption({ label: 'Uncategorised' });
  const selects = () => rows().getByRole('combobox', { name: /^Counts as for / });
  const before = await selects().count();
  expect(before).toBeGreaterThan(1);
  const second = await selects().nth(1).getAttribute('data-focus-key');
  await selects().first().selectOption({ label: 'Split…' });
  await splitGiftsAndGroceries();
  await expect(selects()).toHaveCount(before - 1);
  await expect(selects().first()).toHaveAttribute('data-focus-key', second ?? '');
  await expect(selects().first()).toBeFocused();

  // Put it back.
  await categorySelect().selectOption({ label: 'Gifts' });
  const split = rows().filter({ hasText: 'Split by you' });
  await expect(split).toHaveCount(1);
  await split.getByRole('combobox').selectOption('@bucket');
  await expect(split).toHaveCount(0);
  await categorySelect().selectOption({ label: 'All categories' });
});

/** The Counts as selects of the listed rows. */
const countsAs = () => rows().getByRole('combobox', { name: /^Counts as for / });

test('a split that keeps the row keeps its focus', async () => {
  await openScreen(page, 'Transactions');
  await categorySelect().selectOption({ label: 'Uncategorised' });
  await expect(rows().first()).toBeVisible();
  const key = await countsAs().first().getAttribute('data-focus-key');
  const select = page.locator(`[data-focus-key="${key}"]`);
  await select.selectOption({ label: 'Gifts' });
  await expect(select).toHaveCount(0);
  await categorySelect().selectOption({ label: 'Gifts' });

  await select.selectOption({ label: 'Split…' });
  await splitGiftsAndGroceries();
  await expect(select.locator('option:checked')).toHaveText('Split into 2');
  await expect(select).toBeFocused();

  // Put it back.
  await select.selectOption('@bucket');
  await expect(select).toHaveCount(0);
  await categorySelect().selectOption({ label: 'All categories' });
});

test('focus goes to the Category filter when the last row leaves', async () => {
  await openScreen(page, 'Transactions');
  await categorySelect().selectOption({ label: 'Uncategorised' });
  const search = page.getByLabel('Search transactions');
  await search.fill('25.00');
  await expect(rows()).toHaveCount(1);
  const key = await countsAs().getAttribute('data-focus-key');
  const select = page.locator(`[data-focus-key="${key}"]`);
  // selectOption does not move focus, so focus the select as a keyboard user would have.
  await select.focus();
  await select.selectOption({ label: 'Gifts' });
  await expect(rows()).toHaveCount(0);
  await expect(categorySelect()).toBeFocused();

  // Put it back.
  await categorySelect().selectOption({ label: 'Gifts' });
  await select.selectOption('@bucket');
  await expect(select).toHaveCount(0);
  await search.fill('');
  await categorySelect().selectOption({ label: 'All categories' });
});

test('a split that fails to save brings the dialog back, and Cancel returns to its row', async () => {
  await openScreen(page, 'Transactions');
  await categorySelect().selectOption({ label: 'Uncategorised' });
  const before = await countsAs().count();
  expect(before).toBeGreaterThan(1);
  const key = await countsAs().first().getAttribute('data-focus-key');
  const select = page.locator(`[data-focus-key="${key}"]`);
  await countsAs().first().selectOption({ label: 'Split…' });
  const dialog = page.getByRole('dialog', { name: 'Split transaction' });
  const part = (n) => dialog.getByRole('group', { name: `Part ${n}` });
  await part(1).getByLabel('Amount').fill('0.01');
  await part(1).getByLabel('Category').selectOption({ label: 'Gifts' });
  const rest = (await dialog.getByText(/^Remaining: /).textContent() ?? '').replace('Remaining: ', '');
  await part(2).getByLabel('Amount').fill(rest);
  await part(2).getByLabel('Category').selectOption({ label: 'Groceries' });
  // Record where focus goes: the neighbour row has it before the save fails.
  await page.evaluate(() => {
    const seen = /** @type {string[]} */ (window.__focused = []);
    document.addEventListener('focusin', (e) => seen.push(/** @type {HTMLElement} */ (e.target).dataset.focusKey ?? ''));
  });
  const neighbour = await countsAs().nth(1).getAttribute('data-focus-key');
  await failSaves(page);
  await dialog.getByRole('button', { name: 'Save split' }).click();

  await expect(part(1).getByLabel('Amount')).toHaveValue('0.01');
  await expect(part(2).getByLabel('Amount')).toHaveValue(rest);
  expect(await page.evaluate(() => window.__focused)).toContain(neighbour);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(countsAs()).toHaveCount(before);
  await expect(select).toBeFocused();

  // Reload so saving works again. It resets window.__csp, so check what it has seen first.
  expect(await page.evaluate(() => window.__csp)).toEqual([]);
  await page.reload();
});
