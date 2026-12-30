import { test, expect } from '@playwright/test';
import {
  expectNoAxeViolations, trackCspViolations, importFiles, readStore, openScreen, navButton, setBucketCategory, FIXTURE_ACCOUNTS, skipToCard, cardHeading, shown,
} from './helpers.js';

/** The row of a bucket, found by its name. */
const rowOf = (page, name) => page.getByRole('row').filter({ has: page.getByRole('button', { name, exact: true }) });
const categoryOf = async (page, name) => (await readStore(page, 'buckets')).find((b) => b.displayName === name)?.categoryId;

test.beforeEach(async ({ page }) => {
  await trackCspViolations(page);
  // The first half of setupFixtureApp, without savings, and with nothing categorised.
  await page.goto('./');
  await expect(page.locator('#screen h2')).toHaveText('Help');
  const wholeYear = /** @type {[string, string]} */ (['01/11/2025', '31/10/2026']);
  await importFiles(page, { files: ['bank-a-current.csv'], account: FIXTURE_ACCOUNTS.bankA, covers: wholeYear });
  await importFiles(page, { files: ['card.csv'], account: FIXTURE_ACCOUNTS.card, covers: wholeYear });
  await importFiles(page, {
    files: ['bank-b-2026-08.csv', 'bank-b-2026-09.csv', 'bank-b-2026-10.csv'], account: FIXTURE_ACCOUNTS.bankB, covers: 'whole-month',
  });
  await expect.poll(async () => (await readStore(page, 'batches')).length).toBe(5);
});

test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => window.__csp)).toEqual([]);
});

test('nav count, suggestion and Accept', async ({ page }) => {
  const nav = navButton(page, 'Buckets');
  await expect(nav).toHaveAccessibleName('Buckets, 5 suggestions');
  await expect(nav).toHaveClass(/\battention\b/);

  await openScreen(page, 'Buckets');
  await expect(page.getByRole('columnheader'))
    .toHaveText(['Select', 'Name', 'Total ↓', 'Transactions', 'Category']);
  const tesco = rowOf(page, 'Tesco Stores');
  const chip = (/** @type {string} */ name) => rowOf(page, name).locator('.suggested-chip');
  await expect(chip('Tesco Stores')).toHaveText('Groceries');
  await expect(tesco.getByRole('button', { name: 'Accept Groceries for Tesco Stores' })).toBeVisible();
  await expect(tesco.getByRole('combobox')).toHaveCount(0);
  await expect(chip('Parking Meter')).toHaveCount(0);
  await expectNoAxeViolations(page);

  await tesco.getByRole('button', { name: 'Accept Groceries for Tesco Stores' }).click();
  const groceries = (await readStore(page, 'categories')).find((c) => c.name === 'Groceries').id;
  expect(await categoryOf(page, 'TESCO STORES')).toBe(groceries);
  await expect(page.getByRole('combobox', { name: 'Category for Tesco Stores', exact: true })).toHaveValue(groceries);
  await expect(page.getByRole('combobox', { name: 'Category for Tesco Stores', exact: true })).toBeFocused();
  await expect(nav).toHaveAccessibleName('Buckets, 4 suggestions');
  await expect(chip('Tesco Stores')).toHaveCount(0);

  await setBucketCategory(page, 'SPOTIFY', 'Entertainment');
  await expect(nav).toHaveAccessibleName('Buckets, 3 suggestions');
});

test('Accept buttons line up after names of different lengths', async ({ page }) => {
  await openScreen(page, 'Buckets');
  const accepts = page.getByRole('table').getByRole('button', { name: /^Accept / });
  await expect(accepts).toHaveCount(5);
  const lefts = await accepts.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
  expect(new Set(lefts).size).toBe(1);
  // The chip still comes first.
  await expect(rowOf(page, 'Tesco Stores').getByRole('cell').last()).toHaveText(/^Groceries\s*Accept\s*Choose another$/);
  if (process.env.SHOT_PATH) await page.getByRole('table').screenshot({ path: process.env.SHOT_PATH });
});

test('a suggestion can be swapped for another category', async ({ page }) => {
  await openScreen(page, 'Buckets');
  const spotify = rowOf(page, 'Spotify');
  await spotify.getByRole('button', { name: 'Choose another category for Spotify', exact: true }).click();
  const select = spotify.getByRole('combobox', { name: 'Category for Spotify', exact: true });
  await expect(select).toBeFocused();
  await expect(select.locator('option:checked')).toHaveText('Choose a category');
  await expect(spotify.locator('.suggested-chip')).toHaveCount(0);
  await select.selectOption({ label: 'Entertainment' });
  const entertainment = (await readStore(page, 'categories')).find((c) => c.name === 'Entertainment').id;
  await expect.poll(() => categoryOf(page, 'SPOTIFY')).toBe(entertainment);
  await expect(select).toBeFocused();
  // Taking the category away brings the suggestion back.
  await select.selectOption({ label: '(none)' });
  await expect(spotify.locator('.suggested-chip')).toHaveText('Subscriptions');
  await expect(spotify.getByRole('button', { name: 'Accept Subscriptions for Spotify' })).toBeFocused();
});

test('accepting under Suggested moves to the next row', async ({ page }) => {
  await openScreen(page, 'Buckets');
  await show(page, 'Suggested').click();
  const accepts = page.getByRole('table').getByRole('button', { name: /^Accept / });
  const second = await accepts.nth(1).getAttribute('aria-label');
  await accepts.first().click();
  await expect(accepts).toHaveCount(4);
  await expect(accepts.first()).toHaveAccessibleName(String(second));
  await expect(accepts.first()).toBeFocused();
});

test('holding Enter on Accept accepts one suggestion', async ({ page }) => {
  await openScreen(page, 'Buckets');
  await show(page, 'Suggested').click();
  const accepts = page.getByRole('table').getByRole('button', { name: /^Accept / });
  await expect(accepts).toHaveCount(5);
  await accepts.first().focus();
  // Without keyup, each further down is a repeat.
  await page.keyboard.down('Enter');
  await expect(accepts).toHaveCount(4);
  await expect(accepts.first()).toBeFocused();
  for (let i = 0; i < 3; i++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(accepts).toHaveCount(4);
  await page.keyboard.press('Enter');
  await expect(accepts).toHaveCount(3);
});

/** One of the Show buttons on Buckets: All, Uncategorised or Suggested. */
const show = (page, name) => page.getByRole('group', { name: 'Show' }).getByRole('button', { name: new RegExp(`^${name}`) });

test('quick double Accept with the filter on', async ({ page }) => {
  await openScreen(page, 'Buckets');
  await show(page, 'Uncategorised').click();
  await page.getByRole('button', { name: 'Accept Shopping for Amazon.co.uk' }).click();
  await page.getByRole('button', { name: 'Accept Transport for Trainline' }).click();
  const shopping = (await readStore(page, 'categories')).find((c) => c.name === 'Shopping').id;
  const transport = (await readStore(page, 'categories')).find((c) => c.name === 'Transport').id;
  await expect.poll(() => categoryOf(page, 'AMAZON.CO.UK')).toBe(shopping);
  await expect.poll(() => categoryOf(page, 'TRAINLINE')).toBe(transport);
  const focused = page.locator(':focus');
  await expect(focused).toHaveAttribute('aria-label', /^(Category|Accept .+) for /);
  await expect(navButton(page, 'Buckets')).toHaveAccessibleName('Buckets, 3 suggestions');
});

test('Show Suggested lists only buckets with a suggestion', async ({ page }) => {
  await openScreen(page, 'Buckets');
  await expect(show(page, 'Suggested')).toHaveAccessibleName('Suggested, 5 suggestions');
  await expect(show(page, 'Suggested')).not.toHaveClass(/\battention\b/);
  await show(page, 'Suggested').click();
  await expect(show(page, 'Suggested')).toHaveAttribute('aria-pressed', 'true');
  const accepts = page.getByRole('table').getByRole('button', { name: /^Accept / });
  // One header row plus the five suggested buckets, each with its Accept.
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(6);
  await expect(accepts).toHaveCount(5);
  // The suggested category is marked in the table.
  await expect(rowOf(page, 'Tesco Stores').locator('.suggested-chip')).toHaveText('Groceries');
  await expectNoAxeViolations(page);

  // Accepting hides the row and hands focus to a neighbour; the count drops.
  await page.getByRole('button', { name: 'Accept Groceries for Tesco Stores' }).click();
  await expect(rowOf(page, 'Tesco Stores')).toHaveCount(0);
  await expect(page.locator(':focus')).toHaveAttribute('aria-label', /^(Category|Accept .+) for /);
  await expect(show(page, 'Suggested')).toHaveAccessibleName('Suggested, 4 suggestions');

  // A bucket categorised another way leaves the list too.
  await setBucketCategory(page, 'SPOTIFY', 'Entertainment');
  await openScreen(page, 'Buckets');
  await expect(show(page, 'Suggested')).toHaveAttribute('aria-pressed', 'true');
  await expect(accepts).toHaveCount(3);

  // With none left, Suggested stays pressed, without a count.
  for (const [cat, name] of [['Groceries', 'SAINSBURYS S/MKT'], ['Shopping', 'AMAZON.CO.UK'], ['Transport', 'TRAINLINE']]) {
    await page.getByRole('button', { name: `Accept ${cat} for ${shown(name)}` }).click();
    await expect.poll(() => categoryOf(page, name)).toBeTruthy();
  }
  await expect(page.getByText('No buckets match.')).toBeVisible();
  await expect(show(page, 'Suggested')).toHaveAccessibleName('Suggested');
  await expect(show(page, 'Suggested')).toHaveAttribute('aria-pressed', 'true');
});

test('accepting every suggestion clears the highlight', async ({ page }) => {
  await openScreen(page, 'Buckets');
  for (const [cat, name] of [['Groceries', 'TESCO STORES'], ['Groceries', 'SAINSBURYS S/MKT'], ['Shopping', 'AMAZON.CO.UK'],
    ['Subscriptions', 'SPOTIFY'], ['Transport', 'TRAINLINE']]) {
    await page.getByRole('button', { name: `Accept ${cat} for ${shown(name)}` }).click();
    await expect.poll(() => categoryOf(page, name)).toBeTruthy();
  }
  const nav = navButton(page, 'Buckets');
  await expect(nav).toHaveAccessibleName('Buckets');
  await expect(nav).not.toHaveClass(/\battention\b/);
  await expectNoAxeViolations(page);
});

test('categorise card marks the suggested category', async ({ page }) => {
  await openScreen(page, 'Categorise');
  await skipToCard(page, 'TESCO STORES');
  const groceries = page.locator('#card').getByRole('button', { name: /^\d* ?Groceries/ });
  await expect(groceries).toHaveAccessibleName(/Groceries Suggested$/);
  await expect(groceries).toContainText('Suggested');
  await expect(page.locator('#card button', { hasText: 'Suggested' })).toHaveCount(1);
  await skipToCard(page, 'PARKING METER');
  await expect(page.locator('#card button', { hasText: 'Suggested' })).toHaveCount(0);
});

test('a suggestion can be accepted from the question', async ({ page }) => {
  await openScreen(page, 'Categorise');
  await skipToCard(page, 'TESCO STORES');
  const question = page.getByRole('region', { name: 'What is this for?' });
  await expect(question).toContainText('Looks like Groceries');
  await question.getByRole('button', { name: 'Accept Groceries', exact: true }).click();
  const groceries = (await readStore(page, 'categories')).find((c) => c.name === 'Groceries').id;
  await expect.poll(() => categoryOf(page, 'TESCO STORES')).toBe(groceries);
  await expect(cardHeading(page)).not.toHaveText('Tesco Stores');
  await expect(page.locator('#card')).toBeFocused();
  await skipToCard(page, 'PARKING METER');
  await expect(page.locator('#card')).not.toContainText('Looks like');
});

test('Enter on the card accepts the suggestion', async ({ page }) => {
  await openScreen(page, 'Categorise');
  await skipToCard(page, 'TESCO STORES');
  await page.locator('#card').focus();
  await page.keyboard.press('Enter');
  const groceries = (await readStore(page, 'categories')).find((c) => c.name === 'Groceries').id;
  await expect.poll(() => categoryOf(page, 'TESCO STORES')).toBe(groceries);
  await expect(cardHeading(page)).not.toHaveText('Tesco Stores');
});

test('Enter on a button keeps its own meaning', async ({ page }) => {
  await openScreen(page, 'Categorise');
  await skipToCard(page, 'AMAZON.CO.UK');
  await page.locator('#card').getByRole('button', { name: /^\d* ?Shopping/ }).focus();
  await page.keyboard.press('Enter');
  const id = async (n) => (await readStore(page, 'categories')).find((c) => c.name === n).id;
  await expect.poll(() => categoryOf(page, 'AMAZON.CO.UK')).toBe(await id('Shopping'));
  await skipToCard(page, 'SPOTIFY');
  await page.locator('#card').getByRole('button', { name: /^\d* ?Eating out/ }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => categoryOf(page, 'SPOTIFY')).toBe(await id('Eating out'));
});

for (const scheme of ['light', 'dark']) {
  test(`suggested mark passes axe in ${scheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openScreen(page, 'Categorise');
    await skipToCard(page, 'TESCO STORES');
    await expect(page.locator('#card button', { hasText: 'Suggested' })).toHaveCount(1);
    await expectNoAxeViolations(page);
  });
}
