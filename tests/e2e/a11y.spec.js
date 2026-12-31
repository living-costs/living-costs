// Whole-app accessibility sweep: every screen, reached through the nav, against the full fixture
// state.
/** @import {Page} from '@playwright/test' */
import { test, expect } from '@playwright/test';
import { expectNoAxeViolations, trackCspViolations, setupFixtureApp, openScreen, skipToCard, focusRingOfFirstButton } from './helpers.js';
import { importedState } from '../unit/helpers/fixture-state.js';
import { seedApp } from './seed.js';
import { applyToState } from '../../src/changes.js';
import { assignBuckets, mergeBuckets } from '../../src/buckets.js';

/** Every nav label, in nav order (src/ui/nav.js). */
const SCREENS = [
  'Help', 'Typical month', 'Categorise', 'Buckets', 'Transactions', 'Transfers', 'Accounts', 'Categories', 'Backup',
];

/** The main tabs: their selected tab names the screen, so the h2 is for screen readers only. */
const MAIN_TABS = ['Help', 'Typical month', 'Categorise'];

/**
 * Visible controls shorter than 32px, described for the failure message. The documented
 * exception: the small nav buttons (Explore and Set up) need only 24px, the WCAG 2.2 AA minimum.
 * @param {Page} p
 */
const shortTargets = (p) => p.evaluate(() => {
  const controls = document.querySelectorAll('button, select, input:not([type=checkbox]):not([type=radio])');
  return [...controls].filter((el) => el.checkVisibility())
    .map((el) => ({ el, height: el.getBoundingClientRect().height }))
    .filter(({ el, height }) => height < (el.matches('nav .nav-row button') ? 24 : 32))
    .map(({ el, height }) => `${el.tagName.toLowerCase()} "${el.textContent?.trim() || el.getAttribute('aria-label') || el.id}" is ${height}px`);
});

/**
 * Move focus with Tab to the first button in the screen, or Shift+Tab from the heading to the
 * last nav button if the screen has none. Real key presses, so the focus counts as keyboard focus.
 * Returns the focused button's outline and whether it matches :focus-visible.
 * @param {Page} p
 */
async function keyboardFocusButton(p) {
  const active = () => p.evaluate(() => {
    const el = document.activeElement;
    return { button: el?.tagName === 'BUTTON', inScreen: !!el && el !== document.getElementById('screen')
      && !!document.getElementById('screen')?.contains(el) };
  });
  // openScreen leaves focus on the screen's h2.
  let found = false;
  for (let i = 0; i < 50; i++) {
    await p.keyboard.press('Tab');
    const now = await active();
    if (!now.inScreen) break;
    if (now.button) { found = true; break; }
  }
  if (!found) {
    await p.locator('#screen h2').focus();
    await p.keyboard.press('Shift+Tab');
    expect((await active()).button, 'Shift+Tab from the heading reaches a button').toBe(true);
  }
  return p.evaluate(() => {
    const el = /** @type {HTMLElement} */ (document.activeElement);
    const style = getComputedStyle(el);
    return { width: style.outlineWidth, style: style.outlineStyle, focusVisible: el.matches(':focus-visible') };
  });
}

/** Run a check in Light, then in Dark. @param {Page} page @param {() => Promise<void>} check */
async function inBothThemes(page, check) {
  for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
    await page.emulateMedia({ colorScheme });
    await check();
  }
}

test.describe('with the full fixture state', () => {
  test.beforeEach(async ({ page }) => {
    await trackCspViolations(page);
    await setupFixtureApp(page);
  });

  test.afterEach(async ({ page }) => {
    expect(await page.evaluate(() => window.__csp)).toEqual([]);
  });

  for (const name of SCREENS) {
    test(`${name}: axe, target size, focus ring and 320px width`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await openScreen(page, name);
      await inBothThemes(page, () => expectNoAxeViolations(page));
      expect(await shortTargets(page)).toEqual([]);
      const tabs = page.locator('.section-tabs button');
      for (let i = 1; i < await tabs.count(); i++) {
        await tabs.nth(i).click();
        await expect(tabs.nth(i)).toHaveAttribute('aria-pressed', 'true');
        await inBothThemes(page, () => expectNoAxeViolations(page));
        expect(await shortTargets(page)).toEqual([]);
        await page.setViewportSize({ width: 320, height: 640 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
        await page.setViewportSize({ width: 1280, height: 720 });
      }
      if (await tabs.count()) await openScreen(page, name);
      // Every dropdown has the drawn chevron.
      expect(await page.evaluate(() => [...document.querySelectorAll('select')]
        .filter((s) => !s.parentElement?.classList.contains('select-box')).length)).toBe(0);

      expect(await keyboardFocusButton(page)).toEqual({ width: '3px', style: 'solid', focusVisible: true });

      await page.setViewportSize({ width: 320, height: 640 });
      await expect(page.locator('#screen h2')).toHaveText(name);
      const box = await page.locator('#screen h2').boundingBox();
      expect((box?.height ?? 0) <= 1, `${name} heading is visually hidden`).toBe(MAIN_TABS.includes(name));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    });
  }

  test('Categorise progress: the percent, a bar of that width and the buckets left, without amounts', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await openScreen(page, 'Categorise');
    const progress = page.locator('#categorise-progress');
    await expect(progress).toHaveText(/^99% categorised\s*3 buckets left$/);
    const [rail, bar] = [await progress.locator('.rail').boundingBox(), await progress.locator('.bar').boundingBox()];
    expect((bar?.width ?? 0) / (rail?.width ?? 1)).toBeCloseTo(0.99, 2);
  });

  test('One-offs opened from Typical month: axe, target size and 320px width', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await openScreen(page, 'Typical month');
    await page.locator('#screen dl.summary').getByRole('button', { name: 'One-offs', exact: true }).click();
    await expect(page.getByRole('heading', { level: 3, name: 'One-offs', exact: true }).and(page.locator('.category-explorer h3'))).toBeFocused();
    await inBothThemes(page, () => expectNoAxeViolations(page));
    expect(await shortTargets(page)).toEqual([]);
    expect(await focusRingOfFirstButton(page)).toEqual({ inScreen: true, width: '3px', style: 'solid', focusVisible: true });
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.getByRole('button', { name: 'Back to Typical month', exact: true }).click();
  });
});

test("a section tab's focus outline isn't covered by the current tab beside it", async ({ page }) => {
  await page.goto('./');
  await openScreen(page, 'Backup');
  const tabs = page.locator('.section-tabs button');
  await tabs.nth(1).click();
  await page.keyboard.press('Shift+Tab');
  await expect(tabs.first()).toBeFocused();
  // The outline reaches past the gap, over the edge of the next tab.
  expect(await tabs.first().evaluate((el) => {
    const next = /** @type {HTMLElement} */ (el.nextElementSibling);
    return Number(getComputedStyle(el).zIndex) > (Number(getComputedStyle(next).zIndex) || 0);
  })).toBe(true);
});

/** axe in both themes, target size, and no sideways scrolling at 320px, in the page or its dialog. @param {Page} page */
async function expectAccessible(page) {
  await inBothThemes(page, () => expectNoAxeViolations(page));
  expect(await shortTargets(page)).toEqual([]);
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => [...document.querySelectorAll('dialog')].filter((d) => d.scrollWidth > d.clientWidth).length)).toBe(0);
  await page.setViewportSize({ width: 1280, height: 720 });
}

test('an opened bucket, its Rename form and the Split bucket dialog: axe, target size and 320px width', async ({ page }) => {
  const state = await importedState(['bankA', 'card']);
  const find = (/** @type {string} */ key) => state.buckets.find((/** @type {any} */ b) => b.keys.includes(key));
  applyToState(state, mergeBuckets(state, find('MARKET STALL').id, [find('FARM SHOP').id], {
    displayName: 'MARKET STALL', categoryId: state.categories.find((/** @type {any} */ c) => c.name === 'Groceries').id,
  }));
  await seedApp(page, state);
  await openScreen(page, 'Buckets');
  await page.getByRole('button', { name: 'Market Stall', exact: true }).click();
  const rename = page.getByRole('button', { name: 'Rename', exact: true });
  await expect(rename).toBeVisible();
  await expectAccessible(page);
  await rename.click();
  await page.getByLabel('New name for Market Stall').fill('');
  await page.keyboard.press('Enter');
  await expect(page.locator('#bucket-rename-error')).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Split bucket…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Split', exact: true }).click();
  await expect(page.locator('#split-bucket-error')).toBeVisible();
  await expectAccessible(page);
});

test('the merge dialog from the categorise card: axe, target size and 320px width', async ({ page }) => {
  const state = await importedState(['bankA']);
  applyToState(state, assignBuckets(state, [{ ...state.transactions[0], id: 'extra', fingerprint: 'extra', rawText: 'TESCO STORE', rawType: undefined }]));
  await seedApp(page, state);
  await openScreen(page, 'Categorise');
  await skipToCard(page, 'TESCO STORES');
  await page.getByRole('button', { name: 'Merge into this…' }).click();
  await expect(page.getByRole('dialog', { name: 'Merge buckets' })).toBeVisible();
  await expectAccessible(page);
});
