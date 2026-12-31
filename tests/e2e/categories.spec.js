import { test, expect } from '@playwright/test';
import { expectNoAxeViolations, trackCspViolations, readStore, withExtraDefaults } from './helpers.js';
import defaults from '../../src/default-categories.js';

/** @param {import('@playwright/test').Page} page */
const screenHeading = (page) => page.locator('#screen h2');
/** @param {import('@playwright/test').Page} page */
const table = (page) => page.getByRole('table', { name: 'Your categories' });
/** Row header texts (category names) in display order. */
const names = (page) => table(page).locator('th[scope=row]').allTextContents();
/** Show the New category form. */
const openForm = (page) => page.getByRole('button', { name: 'New category…' }).click();
const overflow = (page) => page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
);

/** Open the Categories screen from the nav. */
async function openCategories(page) {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Categories' }).click();
  await expect(screenHeading(page)).toHaveText('Categories');
  await expect(table(page)).toBeVisible();
}

/** Put rows into an IndexedDB store (test setup only; the app reads it on the next load). */
const putRows = (page, name, rows) => page.evaluate(({ storeName, items }) => new Promise((resolve, reject) => {
  const req = indexedDB.open('living-costs');
  req.onerror = () => reject(req.error);
  req.onsuccess = () => {
    const db = req.result;
    const tx = db.transaction(storeName, 'readwrite');
    for (const item of items) tx.objectStore(storeName).put(item);
    tx.oncomplete = () => { db.close(); resolve(undefined); };
    tx.onerror = () => reject(tx.error);
  };
}), { storeName: name, items: rows });

test.beforeEach(async ({ page }) => {
  await trackCspViolations(page);
  await page.goto('./');
  await expect(screenHeading(page)).toHaveText('Help');
});

test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => window.__csp)).toEqual([]);
});

test('lists the defaults, each under its kind', async ({ page }) => {
  await openCategories(page);
  const list = await names(page);
  expect(list).toHaveLength(defaults.length);
  const kinds = ['spend', 'income', 'contribution', 'saving', 'transfer', 'ignore'];
  expect(list).toEqual(kinds.flatMap((kind) => defaults.filter((d) => d.kind === kind).map((d) => d.name)));
  await expect(table(page).locator('th[scope=rowgroup]')).toHaveText(['Spend', 'Income', 'Contribution', 'Saving', 'Transfer', 'Ignore']);
  await expect(page.getByLabel('Kind for Insurance')).toHaveValue('spend');
  await expect(page.getByLabel('Budget type for Insurance')).toHaveValue('annual');
  await expect(page.getByLabel('Budget type for Ignore')).toHaveCount(0);
  await expect(page.locator('#notices')).not.toContainText('New suggested categories');
  await expectNoAxeViolations(page);
});

test('explains each kind and budget type, with thresholds from tuning', async ({ page }) => {
  await openCategories(page);
  const kinds = page.getByRole('region', { name: 'Kinds' });
  await expect(kinds).toBeHidden();
  await page.getByText('What do kind and budget type mean?').click();
  await expect(kinds.getByRole('term')).toHaveText(['Spend', 'Income', 'Contribution', 'Saving', 'Transfer', 'Ignore']);
  const types = page.getByRole('region', { name: /^Budget types/ });
  await expect(types.getByRole('heading')).toHaveAccessibleName('Budget types Spend, Income, Contribution and Saving only');
  await expect(types.getByRole('term')).toHaveText(['Fixed', 'Variable', 'Annual', 'One-off']);
  await expect(types.getByRole('definition').nth(0)).toContainText('mark a charge Stopped');
  await expect(types.getByRole('definition').nth(1)).toContainText('between percentiles 25 and 75');
  await expectNoAxeViolations(page);
});

/** Red text and outline: a button that deletes never looks like the main action. */
const DANGER = 'rgb(163, 24, 43)';

test('selects draw their own arrow with room beside the border', async ({ page }) => {
  // Chrome's native arrow sits against the border.
  await openCategories(page);
  const style = await page.getByLabel('Kind for Insurance').evaluate((el) => {
    const s = getComputedStyle(el);
    const arrow = getComputedStyle(/** @type {HTMLElement} */ (el.parentElement), '::after');
    return {
      appearance: s.appearance, paddingRight: parseFloat(s.paddingRight),
      stroke: arrow.borderRightWidth, right: parseFloat(arrow.right), width: parseFloat(arrow.width), clicks: arrow.pointerEvents,
    };
  });
  expect(style.appearance).toBe('none');
  expect(style.stroke).toBe('2px');
  // A click on the arrow reaches the select.
  expect(style.clicks).toBe('none');
  // Clear of the border, and of the text.
  expect(style.right).toBeGreaterThanOrEqual(8);
  expect(style.paddingRight - style.right - style.width).toBeGreaterThanOrEqual(8);
});

test('create, retype and delete', async ({ page }) => {
  await openCategories(page);

  // The form shows when asked for.
  await expect(page.getByRole('button', { name: 'Add category' })).toHaveCount(0);
  await openForm(page);
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New category…' })).toBeFocused();
  await openForm(page);

  // Create Pets (spend, Variable): it appears at the end of its kind.
  await page.getByLabel('Name', { exact: true }).fill('Pets');
  await page.getByLabel('Kind', { exact: true }).selectOption({ label: 'Spend' });
  await page.getByLabel('Budget type', { exact: true }).selectOption({ label: 'Variable' });
  await page.getByRole('button', { name: 'Add category' }).click();
  await expect(table(page).locator('tbody').first().locator('th[scope=row]').last()).toHaveText('Pets');
  await expect(page.getByLabel('Budget type for Pets')).toHaveValue('variable');
  await expect(page.getByLabel('Name', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New category…' })).toBeFocused();
  await expectNoAxeViolations(page);

  // Change Insurance to Variable; focus stays on the select and it survives a reload.
  const insurance = page.getByLabel('Budget type for Insurance');
  await insurance.focus(); // selectOption does not move focus; a user's click or keypress would.
  await insurance.selectOption({ label: 'Variable' });
  await expect(insurance).toHaveValue('variable');
  await expect(insurance).toBeFocused();
  await page.reload();
  await openCategories(page);
  await expect(page.getByLabel('Budget type for Insurance')).toHaveValue('variable');
  expect(await names(page)).toContain('Pets');

  // Delete Pets: nothing refers to it, so no reassignment is asked.
  await page.getByRole('button', { name: 'Delete Pets' }).click();
  await expect(page.getByRole('heading', { name: 'Delete Pets' })).toBeFocused();
  await expect(page.getByLabel('Move its items to')).toHaveCount(0);
  await expectNoAxeViolations(page);
  await expect(page.getByRole('button', { name: 'Yes, delete' })).toHaveCSS('color', DANGER);
  await page.getByRole('button', { name: 'Yes, delete' }).click();
  await expect(table(page).getByRole('rowheader', { name: 'Pets' })).toHaveCount(0);
  expect(await names(page)).toHaveLength(defaults.length);
  await expect(screenHeading(page)).toBeFocused();
  await expectNoAxeViolations(page);
});

test('new category validation is shown inline', async ({ page }) => {
  await openCategories(page);
  await openForm(page);
  const name = page.getByLabel('Name', { exact: true });
  await page.getByRole('button', { name: 'Add category' }).click();
  await expect(page.getByText('Enter a name.')).toBeVisible();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expectNoAxeViolations(page);

  await name.fill('gifts');
  await name.press('Enter');
  await expect(page.getByText('There is already a category called Gifts.')).toBeVisible();
  expect(await names(page)).toHaveLength(defaults.length);

  // Transfer and ignore have no budget type.
  await page.getByLabel('Kind', { exact: true }).selectOption({ label: 'Transfer' });
  await expect(page.getByLabel('Budget type', { exact: true })).toBeHidden();
  await name.fill('Savings pot');
  await page.getByRole('button', { name: 'Add category' }).click();
  await expect(table(page).locator('tbody', { hasText: 'Transfer' }).getByRole('rowheader', { name: 'Savings pot' })).toBeVisible();
  await expect(page.getByLabel('Budget type for Savings pot')).toHaveCount(0);
  await expect(page.getByText('There is already a category called Gifts.')).toHaveCount(0);
});

test('switching kind moves the row, and sets or clears the budget type', async ({ page }) => {
  await openCategories(page);
  await page.getByLabel('Kind for Gifts').focus();
  await page.getByLabel('Kind for Gifts').selectOption({ label: 'Transfer' });
  await expect(page.getByLabel('Budget type for Gifts')).toHaveCount(0);
  await expect(page.getByLabel('Kind for Gifts')).toBeFocused();
  const under = (/** @type {string} */ name) => page.locator('tbody', { has: page.getByRole('rowheader', { name, exact: true }) }).locator('th[scope=rowgroup]');
  await expect(under('Gifts')).toHaveText('Transfer');
  await page.getByLabel('Kind for Gifts').selectOption({ label: 'Spend' });
  await expect(page.getByLabel('Budget type for Gifts')).toHaveValue('variable');
  // A budgeted kind keeps its existing budget type.
  await page.getByLabel('Kind for Salary').selectOption({ label: 'Contribution' });
  await expect(page.getByLabel('Budget type for Salary')).toHaveValue('fixed');
  // Other income is still there, so the Income group is too; with nothing left it goes.
  await page.getByLabel('Kind for Other income').selectOption({ label: 'Ignore' });
  await expect(table(page).locator('th[scope=rowgroup]')).toHaveText(['Spend', 'Contribution', 'Saving', 'Transfer', 'Ignore']);
  await expectNoAxeViolations(page);
});

test('rename inline, with errors and cancel', async ({ page }) => {
  await openCategories(page);
  await page.getByRole('button', { name: 'Rename Gifts' }).click();
  const input = page.getByLabel('New name for Gifts');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('Gifts');
  await expectNoAxeViolations(page);

  await input.fill('Health');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('There is already a category called Health.')).toBeVisible();
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expectNoAxeViolations(page);

  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Rename Gifts' })).toBeFocused();
  await expect(table(page).getByRole('rowheader', { name: 'Gifts', exact: true })).toHaveCount(1);

  await page.getByRole('button', { name: 'Rename Gifts' }).click();
  await page.getByLabel('New name for Gifts').fill('Presents');
  await page.getByLabel('New name for Gifts').press('Enter');
  await expect(table(page).getByRole('rowheader', { name: 'Presents', exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Rename Presents' })).toBeFocused();
  await page.reload();
  await openCategories(page);
  await expect(table(page).getByRole('rowheader', { name: 'Presents', exact: true })).toHaveCount(1);
});

test('cards not itemised have their own section after Spend, by their name', async ({ page }) => {
  await openCategories(page);
  await openForm(page);
  await page.getByLabel('Name', { exact: true }).fill('Test card (not itemised)');
  await page.getByRole('button', { name: 'Add category' }).click();
  const sections = table(page).locator('th[scope=rowgroup]');
  await expect(sections).toHaveText(['Spend', 'Cards not itemised', 'Income', 'Contribution', 'Saving', 'Transfer', 'Ignore']);
  const section = (/** @type {string} */ title) => table(page).locator('tbody')
    .filter({ has: page.locator('th[scope=rowgroup]', { hasText: new RegExp(`^${title}$`) }) });
  await expect(section('Cards not itemised').locator('th[scope=row]')).toHaveText(['Test card (not itemised)']);
  await expect(page.getByLabel('Kind for Test card (not itemised)')).toHaveValue('spend');
  await expectNoAxeViolations(page);

  await page.getByRole('button', { name: 'Rename Test card (not itemised)' }).click();
  await page.getByLabel('New name for Test card (not itemised)').fill('Test card');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(section('Spend').locator('th[scope=row]', { hasText: /^Test card$/ })).toHaveCount(1);
  await expect(section('Cards not itemised')).toHaveCount(0);
});

test('section headings are the red Delete uses, in light and dark', async ({ page }) => {
  await openCategories(page);
  const colour = (/** @type {import('@playwright/test').Locator} */ l) => l.first().evaluate((el) => getComputedStyle(el).color);
  for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
    await page.emulateMedia({ colorScheme });
    expect(await colour(table(page).locator('th[scope=rowgroup]'))).toBe(await colour(page.getByRole('button', { name: 'Delete Insurance' })));
    await expectNoAxeViolations(page);
  }
});

test('deleting a category in use asks where its items go', async ({ page }) => {
  const cats = await readStore(page, 'categories');
  const gifts = cats.find((c) => c.name === 'Gifts');
  const ent = cats.find((c) => c.name === 'Entertainment');
  await putRows(page, 'buckets', [{ id: 'bk1', keys: ['card shop'], displayName: 'CARD SHOP', categoryId: gifts.id, exampleRawTexts: [] }]);
  await putRows(page, 'overrides', [
    { fingerprint: 'fp1', categoryId: gifts.id },
    { fingerprint: 'fp2', splits: [{ amountMinor: -100, categoryId: gifts.id }, { amountMinor: -200, categoryId: ent.id }] },
  ]);
  await page.reload();
  await openCategories(page);

  await page.getByRole('button', { name: 'Delete Gifts' }).click();
  await expect(page.getByRole('heading', { name: 'Delete Gifts' })).toBeFocused();
  await expect(page.getByText('Gifts is used by 1 bucket and 2 transactions.')).toBeVisible();
  const target = page.getByLabel('Move its items to');
  await expect(target.locator('option', { hasText: /^Gifts$/ })).toHaveCount(0);
  const names = (await readStore(page, 'categories')).map((c) => c.name)
    .sort((a, b) => a.localeCompare(b, 'en-GB', { sensitivity: 'base' }))
    .filter((n) => n !== 'Gifts');
  await expect(target.locator('option')).toHaveText(['Choose a category', ...names]);
  await expectNoAxeViolations(page);

  // Cancel returns focus to the row's Delete button.
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Delete Gifts' })).toBeFocused();

  await page.getByRole('button', { name: 'Delete Gifts' }).click();
  await expect(page.getByRole('button', { name: 'Delete and move' })).toHaveCSS('color', DANGER);
  await page.getByRole('button', { name: 'Delete and move' }).click();
  await expect(page.getByText('Choose a category to move its items to.')).toBeVisible();
  await expect(page.getByLabel('Move its items to')).toBeFocused();
  await expect(page.getByLabel('Move its items to')).toHaveAttribute('aria-invalid', 'true');
  await expect(table(page).getByRole('rowheader', { name: 'Gifts', exact: true })).toHaveCount(1);
  await expectNoAxeViolations(page);
  await page.getByLabel('Move its items to').selectOption({ label: 'Entertainment' });
  await page.getByRole('button', { name: 'Delete and move' }).click();
  await expect(table(page).getByRole('rowheader', { name: 'Gifts', exact: true })).toHaveCount(0);

  const buckets = await readStore(page, 'buckets');
  const overrides = await readStore(page, 'overrides');
  expect(buckets[0].categoryId).toBe(ent.id);
  expect(overrides.find((o) => o.fingerprint === 'fp1').categoryId).toBe(ent.id);
  expect(overrides.find((o) => o.fingerprint === 'fp2').splits.map((p) => p.categoryId)).toEqual([ent.id, ent.id]);
  expect((await readStore(page, 'categories')).some((c) => c.id === gifts.id)).toBe(false);
});

test('reflows at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openCategories(page);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Rename Gifts' }).click();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Delete Gifts' }).click();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await expectNoAxeViolations(page);
});

test('new suggested categories can be added', async ({ page }) => {
  await withExtraDefaults(page, [
    { id: 'pets', name: 'Pets', kind: 'spend', budgetType: 'variable' },
    { id: 'garden', name: 'Garden', kind: 'spend', budgetType: 'fixed' },
  ]);
  await page.reload();
  const notice = page.locator('#notices');
  await expect(notice).toContainText('New suggested categories: Pets, Garden');
  await expectNoAxeViolations(page);
  await notice.getByRole('button', { name: 'Add' }).click();
  await expect(notice).not.toContainText('New suggested categories');
  await expect(screenHeading(page)).toBeFocused();

  await openCategories(page);
  expect(await names(page)).toEqual(expect.arrayContaining(['Pets', 'Garden']));
  await expect(page.getByLabel('Budget type for Garden')).toHaveValue('fixed');

  await page.reload();
  await expect(screenHeading(page)).toBeVisible();
  await expect(notice).not.toContainText('New suggested categories');
});

test('new suggested categories can be dismissed, keeping other notices', async ({ page }) => {
  await withExtraDefaults(page, [{ id: 'pets', name: 'Pets', kind: 'spend', budgetType: 'variable' }]);
  await page.reload();
  const notice = page.locator('#notices');
  await expect(notice).toContainText('New suggested categories: Pets');
  // Another notice already there must survive.
  await page.evaluate(() => {
    const p = document.createElement('p');
    p.id = 'other-notice';
    p.textContent = 'Other notice';
    document.getElementById('notices')?.append(p);
  });
  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).not.toContainText('New suggested categories');
  await expect(page.locator('#other-notice')).toHaveText('Other notice');

  await openCategories(page);
  expect(await names(page)).not.toContain('Pets');
  await page.reload();
  await expect(screenHeading(page)).toBeVisible();
  await expect(notice).not.toContainText('New suggested categories');
});

test('double-clicking Add on the suggestions adds each category once', async ({ page }) => {
  await withExtraDefaults(page, [
    { id: 'pets', name: 'Pets', kind: 'spend', budgetType: 'variable' },
    { id: 'garden', name: 'Garden', kind: 'spend', budgetType: 'fixed' },
  ]);
  await page.reload();
  const notice = page.locator('#notices');
  await expect(notice).toContainText('New suggested categories: Pets, Garden');
  await notice.getByRole('button', { name: 'Add' }).dblclick();
  await expect(notice).not.toContainText('New suggested categories');

  await openCategories(page);
  const list = await names(page);
  expect(list.filter((n) => n === 'Pets')).toHaveLength(1);
  expect(list.filter((n) => n === 'Garden')).toHaveLength(1);
  const stored = (await readStore(page, 'categories')).map((c) => c.name);
  expect(stored.filter((n) => n === 'Pets')).toHaveLength(1);
  expect(stored.filter((n) => n === 'Garden')).toHaveLength(1);
});

test('double-clicking Add category adds it once', async ({ page }) => {
  await openCategories(page);
  await openForm(page);
  await page.getByLabel('Name', { exact: true }).fill('Pets');
  await page.getByRole('button', { name: 'Add category' }).dblclick();
  await expect(table(page).getByRole('rowheader', { name: 'Pets', exact: true })).toBeVisible();
  expect((await readStore(page, 'categories')).filter((c) => c.name === 'Pets')).toHaveLength(1);
  expect(await names(page)).toHaveLength(defaults.length + 1);
  // The second click is ignored, rather than submitting the cleared form.
  await expect(page.getByText('Enter a name.')).toHaveCount(0);
});
