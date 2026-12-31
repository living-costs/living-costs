// The dot on the Backup button: when this browser holds changes that aren't in a backup.
/** @import {Page} from '@playwright/test' */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  trackCspViolations, importFiles, openScreen, readStore, patchSettings, withExtraDefaults, navButton,
  expectNoAxeViolations, FIXTURE_ACCOUNTS, openSection, sectionTab, failSaves,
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

/**
 * Change Insurance's budget type on Categories, and wait until it is stored.
 * @param {Page} page
 * @param {string} [label]
 */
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

test("a new default category doesn't count", async ({ page }) => {
  await firstVisit(page);
  await withExtraDefaults(page, [{ id: 'pets', name: 'Pets', kind: 'spend', budgetType: 'variable' }]);
  await page.reload();
  await expect.poll(async () => (await readStore(page, 'categories')).some((c) => c.name === 'Pets')).toBe(true);
  expect(await flag(page)).toBeUndefined();
});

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
  await openSection(page, 'Your accounts');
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
  await openSection(page, 'Restore');
  await page.getByLabel('Restore from backup', { exact: true })
    .setInputFiles(fileURLToPath(new URL('../fixtures/backups/v4.json', import.meta.url)));
  await expect(page.getByRole('status').filter({ hasText: 'Backup restored.' })).toBeVisible();
  expect(await flag(page)).toBeUndefined();

  await changeInsurance(page);
  expect(await flag(page)).toBe(true);
  await openScreen(page, 'Backup');
  await openSection(page, 'Start again');
  await page.getByRole('button', { name: 'Delete…', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'All data deleted.' })).toBeVisible();
  expect(await flag(page)).toBeUndefined();
});

test('a settings change saved with a data change keeps the marker', async ({ page }) => {
  await firstVisit(page);
  const inMemory = await page.evaluate(async () => {
    const { openStore } = await import(new URL('src/store.js', document.baseURI).href);
    const { store } = await openStore();
    // Not awaited one by one, so the second is asked for before the first is stored.
    await Promise.all([
      store.apply({ put: { categories: [{ ...store.state.categories[0], name: 'Renamed' }] } }),
      store.apply((/** @type {any} */ s) => ({ put: { settings: [{ ...s.settings, helpDismissed: true }] } })),
    ]);
    return store.state.settings;
  });
  expect(inMemory).toMatchObject({ unbackedChanges: true, helpDismissed: true });
  expect(await settingsRow(page)).toMatchObject({ unbackedChanges: true, helpDismissed: true });
  expect((await readStore(page, 'categories')).some((c) => c.name === 'Renamed')).toBe(true);
});

test("a failed save doesn't stop the next one", async ({ page }) => {
  await firstVisit(page);
  const result = await page.evaluate(async () => {
    const { openStore } = await import(new URL('src/store.js', document.baseURI).href);
    const { store } = await openStore();
    let unhandled = 0;
    window.addEventListener('unhandledrejection', () => { unhandled++; });
    const settled = await Promise.allSettled([
      store.apply({ put: { categories: [{ name: 'No id', kind: 'spend', position: 100 }] } }),
      store.apply({ put: { categories: [{ id: 'good', name: 'Good', kind: 'spend', position: 101 }] } }),
    ]);
    // Unhandled rejections are reported in a later task.
    await new Promise((resolve) => setTimeout(resolve, 50));
    return {
      statuses: settled.map((r) => r.status), unhandled,
      names: store.state.categories.map((/** @type {any} */ c) => c.name),
    };
  });
  expect(result.statuses).toEqual(['rejected', 'fulfilled']);
  expect(result.unhandled).toBe(0);
  expect(result.names).toContain('Good');
  expect(result.names).not.toContain('No id');
  const stored = (await readStore(page, 'categories')).map((c) => c.name);
  expect(stored).toContain('Good');
  expect(stored).not.toContain('No id');
});

/** A failed save that nothing waits for is still reported, once. @param {Page} page */
async function expectOneSaveError(page) {
  const banners = page.locator('#notices .banner');
  await expect(banners).toHaveText(/Something went wrong saving your changes\. Nothing was saved\./);
  // Time for a second report to show, if there were one.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
  await expect(banners).toHaveCount(1);
}

test("a budget type that can't be saved says so", async ({ page }) => {
  await firstVisit(page);
  await openScreen(page, 'Categories');
  await failSaves(page);
  await page.getByLabel('Budget type for Insurance').selectOption({ label: 'Variable' });
  await expectOneSaveError(page);
});

test("a Got it that can't be saved says so", async ({ page }) => {
  await firstVisit(page);
  await failSaves(page);
  await page.getByRole('button', { name: 'Got it' }).click();
  await expectOneSaveError(page);
});

test('a change made while a restore is being stored keeps the flag', async ({ page }) => {
  // A default the backup lacks, so the restore is followed by a save of its own.
  await withExtraDefaults(page, [{ id: 'pets', name: 'Pets', kind: 'spend', budgetType: 'variable' }]);
  await firstVisit(page);
  const restore = async () => {
    await openScreen(page, 'Backup');
    await openSection(page, 'Restore');
    await page.getByLabel('Restore from backup', { exact: true })
      .setInputFiles(fileURLToPath(new URL('../fixtures/backups/v4.json', import.meta.url)));
    await expect(heading(page)).toHaveText('Help');
    await expect(page.getByRole('status').filter({ hasText: 'Backup restored.' })).toBeVisible();
  };
  // Restored once first, so the category changed below has the same id as the backup's.
  await page.evaluate(() => { window.confirm = () => true; });
  await restore();
  expect(await flag(page)).toBeUndefined();
  await page.evaluate(() => {
    window.confirm = () => {
      // Runs once the restore has asked for its write, and before that write has finished.
      queueMicrotask(() => {
        const nav = [...document.querySelectorAll('nav button')].find((b) => b.textContent === 'Categories');
        /** @type {HTMLButtonElement} */ (nav).click();
        const select = /** @type {HTMLSelectElement} */ (document.querySelector('[aria-label="Budget type for Insurance"]'));
        select.value = 'variable';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      return true;
    };
  });
  await restore();
  const categories = await readStore(page, 'categories');
  expect(categories.find((c) => c.name === 'Insurance')?.budgetType).toBe('variable');
  expect(categories.some((c) => c.name === 'Pets')).toBe(true);
  expect(await flag(page)).toBe(true);
});

/** Today as the Backup screen shows it. @param {Page} page */
const todayShown = (page) => page.evaluate(() => {
  const d = new Date();
  const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
});

test('the dot is shown and named', async ({ page }) => {
  await page.addInitScript(noPicker);
  await firstVisit(page);
  const backup = navButton(page, 'Backup');
  await expect(backup).not.toHaveClass(/\bdot\b/);
  await expect(backup).toHaveAccessibleName('Backup');

  const expectDot = async () => {
    await expect(backup).toHaveClass(/\bdot\b/);
    await expect(backup).toHaveAccessibleName('Backup, changes not backed up');
  };
  await changeInsurance(page);
  await expectDot();
  await page.reload();
  await expectDot();
  await openScreen(page, 'Backup');
  await expect(page.locator('#backup-last')).toHaveText('Not backed up yet.');

  await saveBackup(page);
  const shown = await todayShown(page);
  await expect(backup).not.toHaveClass(/\bdot\b/);
  await expect(backup).toHaveAccessibleName('Backup');
  await expect(page.locator('#backup-last')).toHaveText(`Last backup: ${shown}.`);
  await expect(sectionTab(page, 'Save')).toHaveAccessibleName('Save');
  await expect(sectionTab(page, 'Save')).not.toHaveClass(/\bdot\b/);

  await changeInsurance(page, 'Fixed');
  await expectDot();
  await openScreen(page, 'Backup');
  await expect(page.locator('#backup-last')).toHaveText(`You've made changes since your last backup on ${shown}.`);
  await expect(sectionTab(page, 'Save')).toHaveAccessibleName('Save, changes not backed up');
  await expect(sectionTab(page, 'Save')).toHaveClass(/\bdot\b/);
});

test('the dot never moves a nav button', async ({ page }) => {
  await firstVisit(page);
  const boxes = () => page.evaluate(() => [...document.querySelectorAll('nav button')].map((b) => {
    const { x, y, width, height } = b.getBoundingClientRect();
    return { name: b.textContent, x, y, width, height };
  }));
  for (const viewport of [{ width: 1280, height: 720 }, { width: 320, height: 640 }]) {
    await page.setViewportSize(viewport);
    for (const screen of ['Help', 'Backup']) {
      /** @param {boolean} on */
      const measure = async (on) => {
        await patchSettings(page, { unbackedChanges: on });
        await page.reload();
        await openScreen(page, screen);
        await expect(navButton(page, 'Backup')).toHaveAccessibleName(on ? 'Backup, changes not backed up' : 'Backup');
        return boxes();
      };
      const off = await measure(false);
      expect(off.length).toBeGreaterThan(9);
      expect(await measure(true), `${screen} at ${viewport.width}px`).toEqual(off);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    }
  }
});

test('the dot stands out in both themes', async ({ page }) => {
  await firstVisit(page);
  await patchSettings(page, { unbackedChanges: true });
  for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
    await page.emulateMedia({ colorScheme });
    await page.reload();
    for (const screen of ['Help', 'Backup']) {
      await openScreen(page, screen);
      const { width, ratio } = await navButton(page, 'Backup').evaluate((button) => {
        const dot = getComputedStyle(button, '::after');
        /** WCAG relative luminance of an rgb() colour. @param {string} rgb */
        const luminance = (rgb) => {
          const [r, g, b] = (rgb.match(/[\d.]+/g) ?? []).map(Number)
            .map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const [hi, lo] = [luminance(dot.backgroundColor), luminance(getComputedStyle(button).backgroundColor)]
          .sort((x, y) => y - x);
        return { width: dot.width, ratio: (hi + 0.05) / (lo + 0.05) };
      });
      expect(width, `${screen}, ${colorScheme}`).toBe('6px');
      expect(ratio, `${screen}, ${colorScheme}`).toBeGreaterThanOrEqual(3);
      await expectNoAxeViolations(page);
    }
  }
});
