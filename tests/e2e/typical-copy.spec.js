// Typical month: copying Regular spending for a spreadsheet, against the full fixture state.
// One page is set up once and shared, in order, by every test here.
/** @import {Page, BrowserContext} from '@playwright/test' */
import { test, expect } from '@playwright/test';
import {
  trackCspViolations, trackRequests, setupFixtureApp, openScreen, expectBesideHeading, expectNoAxeViolations,
} from './helpers.js';

test.describe.configure({ mode: 'serial' });

/** @type {BrowserContext} */
let context;
/** @type {Page} */
let page;

test.beforeAll(async ({ browser, baseURL }) => {
  context = await browser.newContext({ baseURL });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  page = await context.newPage();
  await trackCspViolations(page);
  await setupFixtureApp(page);
  await openScreen(page, 'Typical month');
});

test.afterAll(async () => {
  expect(await page.evaluate(() => window.__csp)).toEqual([]);
  await context.close();
});

const button = () => page.getByRole('button', { name: 'Copy for a spreadsheet', exact: true });
const status = () => page.locator('section[aria-labelledby="typical-living"]').getByRole('status');
const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
const FAILED = "Couldn't copy. Your browser blocked access to the clipboard.";
/** The table's names and typical amounts, as the copied text should have them. */
const fromTable = async () => {
  const rows = await page.getByRole('table', { name: 'Regular spending', exact: true }).locator('tbody tr')
    .evaluateAll((trs) => trs.map((r) => [r.querySelector('th')?.firstChild?.textContent ?? '',
      (r.querySelectorAll('td')[1].textContent ?? '').replace(/[£,]/g, '')]));
  return rows.sort((a, b) => a[0].localeCompare(b[0], 'en-GB', { sensitivity: 'base' })).map((r) => r.join('\t'));
};

test('copies the table by name, with no requests', async () => {
  const requests = trackRequests(page);
  await expect(button()).toHaveCount(1);
  await expectBesideHeading(page.getByRole('heading', { name: 'Regular spending', exact: true }), button());
  const rows = await fromTable();
  await button().click();
  await expect(status()).toHaveText(`Copied ${rows.length} categories.`);
  await expect(button()).toBeFocused();
  expect((await clipboard()).split('\n')).toEqual(['Category\tPer month', ...rows]);
  expect(rows).toContain('Groceries\t737.84');
  expect(rows).toContain('Other Card (not itemised)\t147.50');
  expect(requests()).toEqual([]);
});

test('a blocked or missing clipboard says so, replacing the last message', async () => {
  for (const value of ['blocked', 'missing']) {
    await button().click();
    await expect(status()).toHaveText(/^Copied/);
    await page.evaluate((v) => Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: v === 'missing' ? undefined : { writeText: () => Promise.reject(new DOMException('no', 'NotAllowedError')) },
    }), value);
    await button().click();
    await expect(status()).toHaveText(FAILED);
    await page.evaluate(() => { delete (/** @type {any} */ (navigator)).clipboard; });
  }
});

test('comparing a month clears the message and still copies the typical figures', async () => {
  await page.getByLabel('Compare with').selectOption('2026-10');
  await expect(status()).toHaveText('');
  const rows = await fromTable();
  await page.evaluate(() => navigator.clipboard.writeText('old')); // the last test copied the same figures
  await button().click();
  await expect(status()).toHaveText(/^Copied/);
  expect((await clipboard()).split('\n')).toEqual(['Category\tPer month', ...rows]);
  await page.getByLabel('Compare with').selectOption('');
});

test('axe passes with the message showing, and 320px has no horizontal scroll', async () => {
  await button().click();
  await expect(status()).toHaveText(/^Copied/);
  await expectNoAxeViolations(page);
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('Copied goes after five seconds from the last copy, but a failure stays', async () => {
  await page.clock.install();
  await button().click();
  await expect(status()).toHaveText(/^Copied/);
  await page.clock.runFor(3000);
  await button().click();
  await expect(status()).toHaveText(/^Copied/);
  await page.clock.runFor(4000); // 7 seconds after the first copy, 4 after the second
  await expect(status()).toHaveText(/^Copied/);
  await page.clock.runFor(1000);
  await expect(status()).toHaveText('');

  await button().click();
  await expect(status()).toHaveText(/^Copied/);
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }));
  await button().click();
  await expect(status()).toHaveText(FAILED);
  await page.clock.runFor(10000);
  await expect(status()).toHaveText(FAILED);
});
