// The Typical month screen against the full fixture state, reached through the real UI.
// One page is set up once and shared, in order, by every test here.
/** @import {Page, BrowserContext} from '@playwright/test' */
import { test, expect } from '@playwright/test';
import { expectNoAxeViolations, trackCspViolations, setupFixtureApp, openScreen } from './helpers.js';

test.describe.configure({ mode: 'serial' });

/** @type {BrowserContext} */
let context;
/** @type {Page} */
let page;

/** @param {Page} p */
const screenHeading = (p) => p.locator('#screen h2');

/** A table by its name (its section heading). */
const table = (name) => page.getByRole('table', { name, exact: true });

/** A row of a typical-month table by its category name. */
const row = (tableName, category) => table(tableName).getByRole('row')
  .filter({ has: page.getByRole('checkbox', { name: `Tick ${category}`, exact: true }) });

/** The type under the category's name, and the Per month and Per year cells (the first cell is the tick box). */
async function cells(tableName, category) {
  const r = row(tableName, category);
  await expect(r).toHaveCount(1);
  const type = await r.getByRole('rowheader').locator('.detail').textContent();
  const [, perMonth, perYear] = await r.getByRole('cell').allTextContents();
  return { type, perMonth, perYear };
}

/** The value beside one label in the summary list. */
const summary = (label) => page.locator('dl.summary dt').filter({ hasText: new RegExp(`^${label}( ›)?$`) })
  .locator('xpath=following-sibling::dd[1]');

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

test('heading and window', async () => {
  await expect(screenHeading(page)).toHaveText('Typical month');
  await expect(page.locator('#typical-window')).toHaveText('12 complete months');
  await expect(page.getByText('complete months so far')).toHaveCount(0);
  await expect(page.getByText('has no statements after')).toHaveCount(0);
});

test('rows show the reconciled figures', async () => {
  expect(await cells('Income', 'Salary')).toEqual({ type: 'Fixed', perMonth: '£2,500.00', perYear: '£30,000.00' });
  expect((await cells('Regular spending', 'Subscriptions')).perMonth).toBe('£89.97');
  expect((await cells('Contributions', 'Contributions from others')).perMonth).toBe('£550.00');
  expect(await cells('Regular spending', 'Housing (rent or mortgage)')).toMatchObject({ type: 'Fixed', perMonth: '£900.00' });
  expect(await cells('Regular spending', 'Gifts')).toEqual({ type: 'Annual', perMonth: '£40.00', perYear: '£480.00' });
  expect(await cells('Regular spending', 'Other Card (not itemised)'))
    .toMatchObject({ type: 'Variable, £130.00–£160.00', perMonth: '£147.50' });
  expect(await cells('Regular spending', 'Groceries')).toMatchObject({ type: 'Variable, £650.14–£898.40', perMonth: '£737.84' });
  expect((await cells('Income', 'Other income')).perMonth).toBe('£104.14');
  // Largest first.
  await expect(table('Regular spending').getByRole('rowheader').first().getByRole('button')).toHaveText('Housing (rent or mortgage)');
});

test('summary with contributions', async () => {
  await expect(summary('Income')).toHaveText('£2,604.14');
  await expect(summary('Regular spending')).toHaveText('£2,433.70');
  await expect(summary('Contributions from others')).toHaveText('-£550.00');
  await expect(summary('Your share')).toHaveText('£1,883.70');
  await expect(summary('Remaining')).toHaveText('£720.44');
});

test('Remaining is broken down into its parts, a dash for a part with no transactions', async () => {
  const lines = await page.locator('dl.summary').evaluate((dl) => [...dl.querySelectorAll('dt')]
    .map((dt) => `${dt.textContent}: ${dt.nextElementSibling?.textContent}`));
  // One-offs: £2,400.00 over 12 months. Uncategorised: £32.99 of spending, as each account's
  // per month. Not accounted for: £720.44 − £200.00 − £2.75.
  expect(lines.slice(lines.indexOf('Remaining: £720.44'))).toEqual([
    'Remaining: £720.44', 'Saved: —none', 'One-offs ›: £200.00', 'Uncategorised ›: £2.75', 'Ignored: —none',
    'Not accounted for: £517.69', 'Ticked: —none',
  ]);
  // The › is decoration, not part of the button's name.
  await expect(page.locator('dl.summary').getByRole('button', { name: 'One-offs', exact: true })).toHaveCount(1);
  // What "not accounted for" holds folds out.
  const why = page.getByText('The gap between a typical month and your actual months, and money in accounts you don\'t track.', { exact: true });
  await expect(why).toBeHidden();
  await page.getByText("What is 'not accounted for'?", { exact: true }).click();
  await expect(why).toBeVisible();
  await page.getByText("What is 'not accounted for'?", { exact: true }).click();
  // Remaining is the largest figure.
  const size = (/** @type {string} */ label) => page.locator('dl.summary dt').filter({ hasText: new RegExp(`^${label}$`) })
    .evaluate((dt) => parseFloat(getComputedStyle(dt).fontSize));
  expect(await size('Remaining')).toBeGreaterThan(await size('Regular spending'));
  expect(await size('Ticked')).toBe(await size('Regular spending'));
});

test('one-offs are listed apart from regular spending', async () => {
  await expect(row('Regular spending', 'Big one-offs')).toHaveCount(0);
  const oneOffs = page.getByRole('list', { name: 'One-offs' });
  await expect(oneOffs.getByRole('listitem')).toHaveCount(1);
  await expect(oneOffs).toContainText('Big one-offs');
  await expect(oneOffs).toContainText('£2,400.00');
});

test('bars are decorative and sized against the largest row', async () => {
  const bars = page.locator('#screen span.bar');
  expect(await bars.count()).toBeGreaterThan(0);
  for (const bar of await bars.all()) await expect(bar).toHaveAttribute('aria-hidden', 'true');
  const width = (category) => row('Regular spending', category).locator('span.bar').evaluate((el) => el.style.width);
  expect(await width('Housing (rent or mortgage)')).toBe('100%');
  // Groceries £737.84 of Housing £900.00 is 81.98%, rounded to 82%.
  expect(await width('Groceries')).toBe('82%');
  expect(await width('Eating out')).toBe('2%'); // £14.00 of £900.00 is 1.56%
});

test('no separate uncategorised line: the summary opens the items', async () => {
  await expect(page.locator('#typical-uncategorised')).toHaveCount(0);
  await page.locator('dl.summary').getByRole('button', { name: 'Uncategorised', exact: true }).click();
  await expect(page.locator('.category-explorer h3')).toHaveText('Uncategorised');
  await page.getByRole('button', { name: 'Back to Typical month', exact: true }).click();
});

const panel = () => page.locator('.summary-panel');
const box = async (/** @type {import('@playwright/test').Locator} */ l) => {
  const b = await l.boundingBox();
  if (!b) throw new Error('not shown');
  return b;
};
/** Scroll until the end of Regular spending is at the bottom of the window. */
const scrollPastSpending = () => page.locator('section[aria-labelledby="typical-living"]')
  .evaluate((el) => el.scrollIntoView({ block: 'end' }));

test('the summary stays in view beside the tables', async () => {
  await page.setViewportSize({ width: 1280, height: 800 });
  expect((await box(panel())).x).toBeLessThan((await box(table('Regular spending'))).x);
  await scrollPastSpending();
  const top = (await box(panel())).y;
  expect(top).toBeGreaterThanOrEqual(0);
  expect(top).toBeLessThanOrEqual(40);
});

test('the tables fill their cards', async () => {
  for (const section of await page.locator('.typical-details > section:has(table)').all()) {
    const inner = await section.locator('.scroll').boundingBox();
    const t = await section.locator('table').boundingBox();
    expect(t?.width).toBeCloseTo(inner?.width ?? 0, 0);
  }
});

test('a summary taller than the window can be reached', async () => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('checkbox', { name: 'Tick Groceries', exact: true }).check();
  // Many ticked categories: more names than the fixture has, so the card outgrows the window.
  await panel().locator('.ticked-which').evaluate((el) => { el.textContent = 'Made-up category, '.repeat(60); });
  expect(await panel().evaluate((el) => el.scrollHeight)).toBeGreaterThan(720);
  await scrollPastSpending();
  const last = panel().locator('button, summary').last();
  await last.focus();
  const b = await box(last);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.y + b.height).toBeLessThanOrEqual(720);
  // Still pinned: it scrolled within itself, not by moving the page.
  expect((await box(panel())).y).toBeGreaterThanOrEqual(0);
  await page.getByRole('checkbox', { name: 'Tick Groceries', exact: true }).uncheck();
});

test('a short window does not pin the summary', async () => {
  await page.setViewportSize({ width: 1280, height: 500 });
  await scrollPastSpending();
  // It has scrolled away level with the tables beside it, not stuck near the top of the window.
  const b = await box(panel());
  expect(b.y).toBeLessThan(0);
  expect(b.y).toBeCloseTo((await box(page.locator('section[aria-labelledby="typical-living"]'))).y, 0);
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('the summary is pinned in any window it fits in', async () => {
  await page.setViewportSize({ width: 1280, height: 600 });
  expect((await box(panel())).height).toBeLessThan(600);
  await scrollPastSpending();
  expect((await box(panel())).y).toBeGreaterThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('ticking keeps the explanation open and the card where it was scrolled', async () => {
  await page.setViewportSize({ width: 1280, height: 580 });
  const why = page.getByText('The gap between a typical month', { exact: false });
  await page.getByText("What is 'not accounted for'?", { exact: true }).click();
  await panel().evaluate((el) => { el.scrollTop = 1000; });
  const before = await panel().evaluate((el) => el.scrollTop);
  expect(before).toBeGreaterThan(0);
  await page.getByRole('checkbox', { name: 'Tick Groceries', exact: true }).check();
  await expect(why).toBeVisible();
  expect(await panel().evaluate((el) => el.scrollTop)).toBe(before);
  await page.getByRole('checkbox', { name: 'Tick Groceries', exact: true }).uncheck();
  await page.getByText("What is 'not accounted for'?", { exact: true }).click();
  await expect(why).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('comparing puts the summary above the tables', async () => {
  await page.getByLabel('Compare with').selectOption('2026-10');
  // Remaining stands out in the table as it does in the card.
  await expect(page.locator('table.summary-compare tr.rule td').first()).toHaveCSS('font-weight', '600');
  const b = await box(panel());
  expect(b.y + b.height).toBeLessThan((await box(page.locator('#typical-living'))).y);
  await page.getByLabel('Compare with').selectOption('');
});

test('axe passes', async () => {
  await expectNoAxeViolations(page);
});

test('no horizontal scroll at 320px', async () => {
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(page.locator('#typical-window')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await expectNoAxeViolations(page);
});

test('it is the home screen once there is data and Help is dismissed', async () => {
  await page.reload();
  await expect(screenHeading(page)).toHaveText('Typical month');
  await expect(page.locator('#typical-window')).toBeVisible();
});
