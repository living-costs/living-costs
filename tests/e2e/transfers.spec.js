import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { expectNoAxeViolations, trackCspViolations, importFiles, readStore, writeStore, fixturePath, openScreen, navButton, openSection, sectionTab } from './helpers.js';

const expected = JSON.parse(fs.readFileSync(fixturePath('expected.json'), 'utf8'));

const BANK_A = { new: { name: 'Bank A current', kind: 'bank' }, mapping: 'bankA' };
const SAVINGS = { new: { name: 'Bank A savings', kind: 'bank' }, mapping: 'savings' };
const CARD = { new: { name: 'Credit card', kind: 'card' }, mapping: 'card' };
const BANK_B = { new: { name: 'Bank B joint', kind: 'bank' }, mapping: 'bankB' };

/** @param {import('@playwright/test').Page} page */
const screenHeading = (page) => page.locator('#screen h2');
/** @param {import('@playwright/test').Page} page */
const suggested = (page) => page.getByRole('list', { name: 'Suggested transfers' });
/** @param {import('@playwright/test').Page} page */
const confirmed = (page) => page.getByRole('list', { name: 'Confirmed transfers' });
/** @param {import('@playwright/test').Page} page */
const notTransfers = (page) => page.getByRole('list', { name: 'Not transfers' });
/** The pairs in a list. */
const pairsIn = (list) => list.getByRole('listitem');
/** What a pair says, without its buttons. */
const pairText = (pair) => pair.locator('.side, .amount').allTextContents();


test.beforeEach(async ({ page }) => {
  await trackCspViolations(page);
  await page.goto('./');
  await expect(screenHeading(page)).toHaveText('Help');
  await importFiles(page, { files: ['bank-a-current.csv'], account: BANK_A });
  await importFiles(page, { files: ['bank-a-savings.csv'], account: SAVINGS });
  await importFiles(page, { files: ['card.csv'], account: CARD });
  await importFiles(page, { files: ['bank-b-2026-08.csv', 'bank-b-2026-09.csv', 'bank-b-2026-10.csv'], account: BANK_B });
  await openScreen(page, 'Transfers');
});

test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => window.__csp)).toEqual([]);
});

test('confirm all', async ({ page }) => {
  const navTransfers = navButton(page, 'Transfers');
  await expect(pairsIn(suggested(page))).toHaveCount(expected.transferPairs);
  // The nav shows how many suggestions are left, and is highlighted while any are.
  await expect(navTransfers).toHaveAccessibleName(`Transfers, ${expected.transferPairs} suggestions`);
  await expect(navTransfers).toHaveClass(/\battention\b/);
  await expect(sectionTab(page, 'Suggested')).toHaveAccessibleName(`Suggested, ${expected.transferPairs} suggestions`);
  await expect(page.getByText('The same amount left one account and reached another within 3 days.')).toBeVisible();
  await expectNoAxeViolations(page);

  await page.getByRole('button', { name: `Confirm all ${expected.transferPairs}`, exact: true }).click();
  await expect(suggested(page)).toHaveCount(0);
  await expect(page.getByText('No suggestions.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Suggested transfers' })).toBeFocused();
  await expect(sectionTab(page, 'Suggested')).toHaveAccessibleName('Suggested');
  await expect(sectionTab(page, 'Suggested')).toHaveAttribute('aria-pressed', 'true');
  await openSection(page, 'Confirmed');
  await expect(pairsIn(confirmed(page))).toHaveCount(expected.transferPairs);
  await expect(page.getByText('Left out of spending and income. Undo puts a pair back.')).toBeVisible();
  await expect(navTransfers).toHaveAccessibleName('Transfers');
  await expect(navTransfers).not.toHaveClass(/\battention\b/);
  const pairs = await readStore(page, 'transferPairs');
  expect(pairs).toHaveLength(expected.transferPairs);
  expect(pairs.every((p) => p.status === 'confirmed')).toBe(true);
  await expectNoAxeViolations(page);

  // Undo takes one back out, and it is suggested again; focus moves to the next Undo.
  const firstUndo = pairsIn(confirmed(page)).first().getByRole('button', { name: /^Undo/ });
  const secondUndoName = await pairsIn(confirmed(page)).nth(1).getByRole('button', { name: /^Undo/ }).getAttribute('aria-label');
  await firstUndo.click();
  await expect(pairsIn(confirmed(page))).toHaveCount(expected.transferPairs - 1);
  await expect(navTransfers).toHaveAccessibleName('Transfers, 1 suggestion');
  await expect(sectionTab(page, 'Suggested')).toHaveAccessibleName('Suggested, 1 suggestion');
  await expect(page.getByRole('button', { name: secondUndoName, exact: true })).toBeFocused();
  await openSection(page, 'Suggested');
  await expect(pairsIn(suggested(page))).toHaveCount(1);
  expect(await readStore(page, 'transferPairs')).toHaveLength(expected.transferPairs - 1);
});

test('reject one', async ({ page }) => {
  const first = pairsIn(suggested(page)).first();
  const text = await first.textContent();
  const nextReject = await pairsIn(suggested(page)).nth(1).getByRole('button', { name: /^Not a transfer/ }).getAttribute('aria-label');
  await first.getByRole('button', { name: /^Not a transfer/ }).click();
  await expect(pairsIn(suggested(page))).toHaveCount(expected.transferPairs - 1);
  await expect(pairsIn(suggested(page)).filter({ hasText: text ?? '' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: nextReject, exact: true })).toBeFocused();
  expect((await readStore(page, 'transferPairs')).map((p) => p.status)).toEqual(['rejected']);

  // Confirm one: it moves to Confirmed transfers.
  await pairsIn(suggested(page)).first().getByRole('button', { name: /^Confirm/ }).click();
  await expect(pairsIn(suggested(page))).toHaveCount(expected.transferPairs - 2);
  await openSection(page, 'Confirmed');
  await expect(pairsIn(confirmed(page))).toHaveCount(1);

  await page.reload();
  await openScreen(page, 'Transfers');
  await expect(pairsIn(suggested(page))).toHaveCount(expected.transferPairs - 2);
  await expect(pairsIn(suggested(page)).filter({ hasText: text ?? '' })).toHaveCount(0);
  await openSection(page, 'Confirmed');
  await expect(pairsIn(confirmed(page))).toHaveCount(1);
});

test('not a transfer, then undo, suggests the pair again', async ({ page }) => {
  const notSection = page.getByRole('region', { name: 'Not transfers', exact: true });
  await openSection(page, 'Not transfers');
  await expect(notSection.getByText('None yet.')).toBeVisible();
  await openSection(page, 'Suggested');
  const first = pairsIn(suggested(page)).first();
  const shown = await pairText(first);
  expect(shown).toHaveLength(3);
  const label = /** @type {string} */ (await first.getByRole('button', { name: /^Not a transfer/ }).getAttribute('aria-label'));
  const words = label.replace(/^Not a transfer: /, '');
  await first.getByRole('button', { name: /^Not a transfer/ }).click();
  await expect(pairsIn(suggested(page))).toHaveCount(expected.transferPairs - 1);

  // It is listed under Not transfers, saying the same.
  await openSection(page, 'Not transfers');
  await expect(pairsIn(notTransfers(page))).toHaveCount(1);
  const row = pairsIn(notTransfers(page)).first();
  expect(await pairText(row)).toEqual(shown);
  await expectNoAxeViolations(page);

  // Undo forgets the decision, so the pair is suggested again.
  await row.getByRole('button', { name: `Undo ${words}`, exact: true }).click();
  await expect(notTransfers(page)).toHaveCount(0);
  await expect(notSection.getByText('None yet.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Not transfers' })).toBeFocused();
  await openSection(page, 'Suggested');
  await expect(pairsIn(suggested(page))).toHaveCount(expected.transferPairs);
  expect(await pairText(pairsIn(suggested(page)).first())).toEqual(shown);
  expect(await readStore(page, 'transferPairs')).toEqual([]);
});

test('one section shows at a time, and leaving goes back to Suggested', async ({ page }) => {
  const names = ['Suggested transfers', 'Confirmed transfers', 'Not transfers', "Cards you don't import"];
  for (const [i, tab] of ['Suggested', 'Confirmed', 'Not transfers', "Cards you don't import"].entries()) {
    await openSection(page, tab);
    await expect(sectionTab(page, tab)).toBeFocused();
    await expect(page.locator('#screen h3')).toHaveText([names[i]]);
  }
  await openScreen(page, 'Buckets');
  await openScreen(page, 'Transfers');
  await expect(page.locator('#screen h3')).toHaveText(['Suggested transfers']);

  const how = page.getByText('How do transfers count?', { exact: true });
  const words = page.getByText('Money moving between your own accounts is neither spending nor income, so confirmed transfers are left out of every total. Transfers to or from a Savings account count in Savings.', { exact: true });
  await expect(words).toBeHidden();
  await how.click();
  await expect(words).toBeVisible();
});

test('a pair is side by side when wide, and stacked at 320px', async ({ page }) => {
  const boxes = () => pairsIn(suggested(page)).first().locator('.side').evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect();
    return { left: Math.round(r.left), top: Math.round(r.top) };
  }));
  const [from, to] = await boxes();
  expect(to.left).toBeGreaterThan(from.left);
  expect(to.top).toBe(from.top);
  await page.setViewportSize({ width: 320, height: 800 });
  const [above, below] = await boxes();
  expect(below.left).toBe(above.left);
  expect(below.top).toBeGreaterThan(above.top);
  const width = () => page.evaluate(() => document.documentElement.scrollWidth);
  expect(await width()).toBeLessThanOrEqual(320);

  // Nor does a long name with no spaces widen the page.
  const accounts = await readStore(page, 'accounts');
  await writeStore(page, 'accounts', accounts.map((a) => ({ ...a, name: `${a.name.replaceAll(' ', '')}${'x'.repeat(45)}` })));
  await page.reload();
  await openScreen(page, 'Transfers');
  await expect(pairsIn(suggested(page)).first()).toContainText('xxxxx');
  expect(await width()).toBeLessThanOrEqual(320);
  await openSection(page, "Cards you don't import");
  await page.getByLabel('Repayment bucket').selectOption({ label: 'Other Card PLC' });
  await page.getByLabel('Card name').fill('y'.repeat(50));
  await page.getByRole('button', { name: 'Add card' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Added y' })).toBeVisible();
  expect(await width()).toBeLessThanOrEqual(320);
});

for (const [name, section] of [['Confirm £', 'Suggested'], ['Not a transfer', 'Suggested'], ['Undo', 'Confirmed']]) {
  test(`a double click or a held Enter on ${name} decides one pair`, async ({ page }) => {
    if (section === 'Confirmed') await page.getByRole('button', { name: /^Confirm all/ }).click();
    await openSection(page, section);
    const items = page.locator('.pairs > li');
    const buttons = items.getByRole('button', { name: new RegExp(`^${name}`) });
    await expect(items).toHaveCount(expected.transferPairs);
    // Slow enough for the first click's save to put the next pair under the pointer.
    await buttons.first().click({ clickCount: 2, delay: 150 });
    await expect(items).toHaveCount(expected.transferPairs - 1);
    await expect(buttons.first()).toBeFocused();
    await page.keyboard.down('Enter');
    await expect(items).toHaveCount(expected.transferPairs - 2);
    await expect(buttons.first()).toBeFocused();
    for (let i = 0; i < 3; i++) await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    // A new press still works, and by then any extra decision would have been saved.
    await page.keyboard.press('Enter');
    await expect(items).toHaveCount(expected.transferPairs - 3);
  });
}

test('placeholder', async ({ page }) => {
  await openSection(page, "Cards you don't import");
  const cards = page.getByRole('region', { name: "Cards you don't import" });
  await expect(cards.getByText('None yet.')).toBeVisible();

  // Both fields are needed.
  await page.getByRole('button', { name: 'Add card' }).click();
  await expect(page.getByText('Choose the bucket your repayments to this card are in.')).toBeVisible();
  await expect(page.getByText("Enter the card's name.")).toBeVisible();
  await expect(page.getByLabel('Repayment bucket')).toBeFocused();
  await expectNoAxeViolations(page);

  await page.getByLabel('Repayment bucket').selectOption({ label: 'Other Card PLC' });
  await page.getByLabel('Card name').fill('  Other Card  ');
  await page.getByRole('button', { name: 'Add card' }).click();
  await expect(cards.getByRole('status')).toHaveText('Added Other Card.');
  await expect(sectionTab(page, "Cards you don't import")).toHaveAttribute('aria-pressed', 'true');
  const row = cards.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Other Card', exact: true }) });
  await expect(row).toContainText('Other Card PLC');
  await expect(row).toContainText('GBP');
  // The bucket is linked now, so it is not offered again.
  await expect(page.getByLabel('Repayment bucket').getByRole('option', { name: 'Other Card PLC' })).toHaveCount(0);
  await expectNoAxeViolations(page);

  const accounts = await readStore(page, 'accounts');
  const placeholder = accounts.find((a) => a.kind === 'placeholder');
  expect(placeholder).toMatchObject({ name: 'Other Card', currency: 'GBP' });
  expect(placeholder.repaymentBucketIds).toHaveLength(1);

  await openScreen(page, 'Categories');
  await expect(page.getByRole('table', { name: 'Your categories' })
    .getByRole('rowheader', { name: 'Other Card (not itemised)', exact: true })).toBeVisible();

  await openScreen(page, 'Categorise');
  const group = (/** @type {string} */ name) => page.getByRole('group', { name, exact: true });
  await expect(group('Cards not itemised').getByRole('button')).toHaveText(['Other Card (not itemised)']);
  await expect(group('Variable spending').getByRole('button', { name: 'Other Card' })).toHaveCount(0);

  await openScreen(page, 'Accounts');
  await openSection(page, 'Months covered');
  const byMonth = page.getByRole('table', { name: /^Months covered, / });
  const cells = byMonth.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Other Card', exact: true }) }).getByRole('cell');
  await expect(cells.first()).toHaveText('Not itemised');
  // One cell across the row, in each year's table.
  await expect(cells).toHaveCount(await byMonth.count());
  expect(new Set(await cells.allTextContents())).toEqual(new Set(['Not itemised']));
});
