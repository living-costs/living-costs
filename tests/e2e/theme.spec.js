import { test, expect } from '@playwright/test';
import { expectNoAxeViolations, openScreen, trackCspViolations, importFiles, FIXTURE_ACCOUNTS } from './helpers.js';

const bodyBg = (page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test('auto follows the OS, and the toggle forces and remembers light or dark', async ({ page }) => {
  await trackCspViolations(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  const picker = page.getByRole('group', { name: 'Theme' });
  await expect(picker.getByRole('button', { name: 'Auto' })).toHaveAttribute('aria-pressed', 'true');
  const dark = await bodyBg(page);
  expect(dark).toBe('rgb(24, 17, 27)');

  await picker.getByRole('button', { name: 'Light' }).click();
  await expect(picker.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true');
  expect(await bodyBg(page)).toBe('rgb(248, 244, 248)');

  // Remembered across a reload, and applied without waiting for the app to start.
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
  expect(await bodyBg(page)).toBe('rgb(248, 244, 248)');

  await picker.getByRole('button', { name: 'Dark' }).click();
  expect(await bodyBg(page)).toBe(dark);
  await picker.getByRole('button', { name: 'Auto' }).click();
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await bodyBg(page)).toBe('rgb(248, 244, 248)');
  expect(await page.evaluate(() => localStorage.getItem('living-costs-theme'))).toBeNull();
  expect(await page.evaluate(() => window.__csp)).toEqual([]);
});

test('dark theme passes the accessibility checks', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  await page.getByRole('button', { name: 'Help' }).click();
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Typical month' }).click();
  await expectNoAxeViolations(page);
});

test('Aubergine colours in both themes', async ({ page }) => {
  await page.goto('./');
  const colours = () => page.evaluate(() => [document.body, /** @type {HTMLElement} */ (document.querySelector('header'))]
    .map((el) => getComputedStyle(el).backgroundColor));
  await page.getByRole('button', { name: 'Light', exact: true }).click();
  expect(await colours()).toEqual(['rgb(248, 244, 248)', 'rgb(58, 28, 64)']);
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  expect(await colours()).toEqual(['rgb(24, 17, 27)', 'rgb(44, 23, 49)']);
});

for (const width of [1280, 320]) {
  test(`the header keeps its height from screen to screen at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('./');
    const heights = new Set();
    for (const name of ['Help', 'Buckets', 'Transactions', 'Transfers', 'Categories', 'Accounts', 'Backup']) {
      await openScreen(page, name);
      heights.add((await page.locator('header').boundingBox())?.height);
    }
    expect([...heights]).toHaveLength(1);
  });
}

test('ticked boxes use the accent, not the browser blue', async ({ page }) => {
  await page.goto('./');
  const accent = () => page.evaluate(() => getComputedStyle(document.body).accentColor);
  await page.getByRole('button', { name: 'Light', exact: true }).click();
  expect(await accent()).toBe('rgb(123, 45, 128)');
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  expect(await accent()).toBe('rgb(223, 166, 227)');
});

test('search hints are as dark as other secondary text', async ({ page }) => {
  await page.goto('./');
  await importFiles(page, { files: ['card.csv'], account: FIXTURE_ACCOUNTS.card });
  for (const screen of ['Buckets', 'Transactions']) {
    await openScreen(page, screen);
    // Axe doesn't check placeholders.
    for (const [theme, muted] of [['Light', 'rgb(106, 88, 112)'], ['Dark', 'rgb(187, 169, 192)']]) {
      await page.getByRole('button', { name: theme, exact: true }).click();
      expect(await page.getByRole('searchbox').evaluate((el) => {
        const { color, opacity } = getComputedStyle(el, '::placeholder');
        return { color, opacity };
      })).toEqual({ color: muted, opacity: '1' });
    }
  }
});
