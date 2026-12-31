// The month cells of an opened category, against a small state built here: a month the account's
// statements cover only in part, and one outside them.
import { test, expect } from '@playwright/test';
import { expectNoAxeViolations, trackCspViolations, openScreen } from './helpers.js';
import { seedApp } from './seed.js';
import { emptyState, applyToState } from '../../src/changes.js';

function oneAccount() {
  const state = emptyState();
  const txn = (/** @type {number} */ n, /** @type {string} */ date) => ({
    id: `t${n}`, fingerprint: `f${n}`, accountId: 'a', batchId: 'b', date, amountMinor: -1000, currency: 'GBP',
    rawText: 'CORNER CAFE', bucketId: 'cafe',
  });
  applyToState(state, { put: {
    accounts: [{ id: 'a', name: 'Everyday', currency: 'GBP', kind: 'bank', repaymentBucketIds: [] }],
    batches: [{
      id: 'b', importId: 'i', accountId: 'a', fileName: 'x.csv', fileHash: 'h',
      importedAt: '2026-03-01T00:00:00Z', rowCount: 3, coversFrom: '2026-01-01', coversTo: '2026-02-15',
    }],
    categories: [{ id: 'coffee', name: 'Coffee', kind: 'spend', budgetType: 'variable', position: 0 }],
    buckets: [{ id: 'cafe', keys: ['CORNER CAFE'], displayName: 'Corner Cafe', exampleRawTexts: ['CORNER CAFE'], categoryId: 'coffee' }],
    transactions: [txn(1, '2026-01-10'), txn(2, '2026-02-10'), txn(3, '2026-04-10')],
  } });
  return state;
}

test('part-covered and outside months look and read differently', async ({ browser, baseURL }) => {
  // A context of its own: axe needs a page from browser.newContext().
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await trackCspViolations(page);
  await seedApp(page, oneAccount(), { helpDismissed: true });
  await openScreen(page, 'Categories');
  await page.getByRole('table', { name: 'Your categories', exact: true }).getByRole('button', { name: 'Coffee', exact: true }).click();

  const cell = (/** @type {string} */ month) => page.locator('#screen .month-cells')
    .getByRole('button', { name: new RegExp(`^${month} 2026`) });
  await expect(cell('Feb')).toHaveAccessibleName('Feb 2026 -£10.00, part covered');
  await expect(cell('Feb').locator('.part')).toHaveText('part');
  await expect(cell('Feb')).toHaveClass(/\bpartial\b/);
  await expect(cell('Apr')).toHaveAccessibleName('Apr 2026 -£10.00, outside statements');
  await expect(cell('Apr').locator('.part')).toHaveText('outside');
  await expect(cell('Apr')).toHaveClass(/\bpartial\b/);
  await expect(cell('Jan')).toHaveAccessibleName('Jan 2026 -£10.00');
  await expect(cell('Jan').locator('.part')).toHaveCount(0);
  await expect(cell('Jan')).not.toHaveClass(/\bpartial\b/);
  await expect(page.locator('#screen .month-cells .uncovered')).toHaveText('Mar 2026 Not coveredMar');

  for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
    await page.emulateMedia({ colorScheme });
    await expectNoAxeViolations(page);
  }

  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  // The word fits inside its own cell, so it can't be clipped or run into a neighbour.
  const word = await cell('Apr').locator('.part').boundingBox();
  const box = await cell('Apr').boundingBox();
  if (!word || !box) throw new Error('cell or word not shown');
  expect(word.x).toBeGreaterThanOrEqual(box.x);
  expect(word.x + word.width).toBeLessThanOrEqual(box.x + box.width);

  expect(await page.evaluate(() => window.__csp)).toEqual([]);
  await context.close();
});
