// The dot on the Accounts button and the Ready to import list: accounts missing a statement that
// should be out by the monthly check on the 7th.
/** @import {Page} from '@playwright/test' */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import {
  trackCspViolations, importFiles, pickFiles, openScreen, readStore, writeStore, navButton, openSection,
  expectNoAxeViolations, fixturePath, FIXTURE_ACCOUNTS,
} from './helpers.js';

const BANK = 'Bank A current';
const CARD = 'Credit card';

/** @param {Page} page */
const region = (page) => page.getByRole('region', { name: 'Ready to import', exact: true });
/** @param {Page} page */
const items = (page) => region(page).getByRole('listitem');

/** Fix the browser's clock at midday on `day`. Reload for the app to see it. @param {Page} page @param {string} day */
const setDay = (page, day) => page.clock.setFixedTime(`${day}T12:00:00`);

/** @param {Page} page @param {string} day */
async function reloadOn(page, day) {
  await setDay(page, day);
  await page.reload();
  await expect(page.locator('#screen h2')).toBeVisible();
}

/** Import the bank account to 30/11/2026 and the card to 05/12/2026. @param {Page} page */
async function setup(page) {
  await page.goto('./');
  await importFiles(page, { files: ['bank-a-current.csv'], account: FIXTURE_ACCOUNTS.bankA, covers: ['01/11/2025', '30/11/2026'] });
  await importFiles(page, { files: ['card.csv'], account: FIXTURE_ACCOUNTS.card, covers: ['01/11/2025', '05/12/2026'] });
}

/** On Accounts, the list and the dot agree on which accounts are ready. @param {Page} page @param {string[]} names */
async function expectReady(page, names) {
  const button = navButton(page, 'Accounts');
  if (names.length === 0) {
    await expect(region(page)).toHaveCount(0);
    await expect(button).not.toHaveClass(/\bdot\b/);
    await expect(button).toHaveAccessibleName('Accounts');
    return;
  }
  await expect(items(page)).toHaveCount(names.length);
  // In any order: accounts are stored by their random ids.
  for (const name of names) await expect(items(page).filter({ hasText: name })).toHaveCount(1);
  await expect(button).toHaveClass(/\bdot\b/);
  await expect(button).toHaveAccessibleName('Accounts, statements ready to import');
}

/** @param {Page} page */
const scrollWidth = (page) => page.evaluate(() => document.documentElement.scrollWidth);

test.beforeEach(async ({ page }) => { await trackCspViolations(page); });
test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => /** @type {any} */ (window).__csp)).toEqual([]);
});

test('the dot and list start on the 7th', async ({ page }) => {
  await setDay(page, '2027-01-06');
  await setup(page);
  await expectReady(page, []);

  await reloadOn(page, '2027-01-07');
  await expect(page.locator('#screen h2')).not.toHaveText('Accounts');
  await expect(navButton(page, 'Accounts')).toHaveAccessibleName('Accounts, statements ready to import');
  await openScreen(page, 'Accounts');
  await expectReady(page, [BANK, CARD]);
  await expect(items(page).filter({ hasText: BANK })).toContainText('Imported to 30/11/2026');
  await expect(items(page).filter({ hasText: CARD })).toContainText('Imported to 05/12/2026');
  await expect(page.locator('#screen h3')).toHaveText(['Import statements', 'Ready to import']);
  await expect(page.getByText('A new statement should be out for these.')).toBeVisible();
});

test('the list hides during an import, and goes with the dot once nothing is ready', async ({ page }) => {
  await setDay(page, '2027-01-07');
  await setup(page);
  await expectReady(page, [BANK, CARD]);
  await pickFiles(page, ['bank-b-2026-08.csv']);
  await expect(page.getByRole('group', { name: 'Which account is this?' })).toBeVisible();
  await expect(region(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expectReady(page, [BANK, CARD]);

  await page.getByRole('button', { name: `Skip this month, ${CARD}` }).click();
  await expectReady(page, [BANK]);
  const batch = (await readStore(page, 'batches')).find((b) => b.fileName === 'bank-a-current.csv');
  await writeStore(page, 'batches', [{
    ...batch, id: 'december', importId: 'december', fileHash: 'december', coversFrom: '2026-12-01', coversTo: '2026-12-31',
  }]);
  await page.reload();
  await openScreen(page, 'Accounts');
  await expectReady(page, []);
});

test('importing the last account listed clears the list and the dot without a reload', async ({ page }, testInfo) => {
  await setDay(page, '2027-01-07');
  await page.goto('./');
  await importFiles(page, { files: ['card.csv'], account: FIXTURE_ACCOUNTS.card, covers: ['01/11/2025', '05/12/2026'] });
  await expectReady(page, [CARD]);

  const file = testInfo.outputPath('card-2027-01.csv');
  const header = fs.readFileSync(fixturePath('card.csv'), 'utf8').split(/\r?\n/)[0];
  fs.writeFileSync(file, `${header}\n"20/12/2026","21/12/2026","Purchase","EXAMPLE BOOKSHOP","12.50"\n"04/01/2027","05/01/2027","Purchase","EXAMPLE CAFE","4.20"\n`);
  await importFiles(page, { files: [file], account: { existing: CARD }, covers: ['06/12/2026', '05/01/2027'] });
  await expectReady(page, []);
  await openSection(page, 'Your accounts');
  await expect(page.getByText('06/12/2026 to 05/01/2027')).toBeVisible();
});

test('skip lasts until the next check', async ({ page }) => {
  await setDay(page, '2027-01-07');
  await setup(page);
  await page.getByRole('button', { name: `Skip this month, ${CARD}` }).click();
  await expectReady(page, [BANK]);
  await expect(page.locator('#screen h2')).toBeFocused();
  await page.reload();
  await openScreen(page, 'Accounts');
  await expectReady(page, [BANK]);
  await reloadOn(page, '2027-02-07');
  await openScreen(page, 'Accounts');
  await expectReady(page, [BANK, CARD]);
});

test('stop reminding, and turn it back on', async ({ page }) => {
  await setDay(page, '2027-01-07');
  await setup(page);
  await openSection(page, 'Your accounts');
  await expect(page.getByText('Reminders are off')).toHaveCount(0);
  await openSection(page, 'Import');
  await page.getByRole('button', { name: `Stop reminding, ${CARD}` }).click();
  await expectReady(page, [BANK]);
  await openSection(page, 'Your accounts');
  const card = page.locator('#screen .card', { has: page.getByRole('heading', { name: CARD, exact: true }) });
  await expect(card).toContainText('Reminders are off');
  await page.getByRole('button', { name: `Turn reminders on, ${CARD}` }).click();
  await expect(page.getByText('Reminders are off')).toHaveCount(0);
  await openSection(page, 'Import');
  await expectReady(page, [BANK, CARD]);
});

test('the dot never moves a nav button', async ({ page }) => {
  await setDay(page, '2027-01-06');
  await setup(page);
  const boxes = () => page.evaluate(() => [...document.querySelectorAll('nav button')].map((b) => {
    const { x, y, width, height } = b.getBoundingClientRect();
    return { name: b.textContent, x, y, width, height };
  }));
  for (const viewport of [{ width: 1280, height: 720 }, { width: 320, height: 640 }]) {
    await page.setViewportSize(viewport);
    for (const screen of ['Help', 'Accounts']) {
      /** @param {string} day @param {string} name */
      const measure = async (day, name) => {
        await reloadOn(page, day);
        await openScreen(page, screen);
        await expect(navButton(page, 'Accounts')).toHaveAccessibleName(name);
        return boxes();
      };
      const off = await measure('2027-01-06', 'Accounts');
      expect(off.length).toBeGreaterThan(9);
      expect(await measure('2027-01-07', 'Accounts, statements ready to import'), `${screen} at ${viewport.width}px`).toEqual(off);
      expect(await scrollWidth(page)).toBeLessThanOrEqual(viewport.width);
    }
  }
});

test('the list is accessible in both themes and at 320px', async ({ page }) => {
  await setDay(page, '2027-01-07');
  await setup(page);
  const [account] = await readStore(page, 'accounts');
  await writeStore(page, 'accounts', [{ ...account, id: 'closed', name: 'Closed account', remindersOff: true }]);
  await page.reload();
  await openScreen(page, 'Accounts');
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 720 });
    for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
      await page.emulateMedia({ colorScheme });
      await openSection(page, 'Import');
      await expectReady(page, [BANK, CARD]);
      await expectNoAxeViolations(page);
      await openSection(page, 'Your accounts');
      await expect(page.getByRole('button', { name: 'Turn reminders on, Closed account' })).toBeVisible();
      await expectNoAxeViolations(page);
    }
    expect(await scrollWidth(page)).toBeLessThanOrEqual(width);
  }
});
