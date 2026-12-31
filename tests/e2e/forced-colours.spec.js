// Forced colours (such as Windows high contrast) replace the page's colours, so anything told apart
// by background alone needs a system colour or a border style of its own.
import { test, expect } from '@playwright/test';
import { trackCspViolations, setupFixtureApp, openScreen, openSection } from './helpers.js';

test('bars and the Months covered key can be told apart in forced colours', async ({ page }) => {
  await trackCspViolations(page);
  await page.emulateMedia({ forcedColors: 'active' });
  await setupFixtureApp(page);

  const usualBars = page.locator('td.bar-cell > .bar');
  expect(await usualBars.count()).toBeGreaterThan(0);
  expect(new Set(await usualBars.evaluateAll((els) => els.map((el) => {
    const { borderTopWidth, borderTopStyle } = getComputedStyle(el);
    return `${borderTopWidth} ${borderTopStyle}`;
  })))).toEqual(new Set(['1px solid']));

  await page.getByLabel('Compare with').selectOption('2026-10');
  const look = (/** @type {string} */ selector) => page.locator(selector).evaluateAll((els) => els.map((el) => {
    const { borderTopWidth, borderTopStyle, backgroundColor } = getComputedStyle(el);
    return { border: `${borderTopWidth} ${borderTopStyle}`, background: backgroundColor };
  }));
  for (const selector of ['.bars .bar', '.bar-key .bar']) {
    const bars = await look(selector);
    expect(bars.length).toBeGreaterThan(0);
    expect(new Set(bars.map((b) => b.border))).toEqual(new Set(['1px solid']));
  }
  for (const group of ['.bars', '.bar-key']) {
    const [usual] = await look(`${group} .bar:not(.month)`);
    const [month] = await look(`${group} .bar.month`);
    expect(month.background).not.toBe(usual.background);
  }

  await openScreen(page, 'Accounts');
  await openSection(page, 'Months covered');
  for (const [status, style] of [['covered', 'solid'], ['partial', 'dashed'], ['missing', 'dotted']]) {
    await expect(page.locator(`.swatch.cell-${status}`)).toHaveCSS('border-top-style', style);
  }
  // The key's "No statement" swatch looks like the cells it stands for.
  await expect(page.locator('.cell-missing > span').first()).toHaveCSS('border-top-style', 'dotted');
  expect(await page.evaluate(() => window.__csp)).toEqual([]);
});
