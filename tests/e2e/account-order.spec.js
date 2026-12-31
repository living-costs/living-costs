// The order accounts are listed in: by kind, then name, with cards that aren't imported last.
/** @import {Page} from '@playwright/test' */
/** @import {State, Account} from '../../src/types.js' */
import { test, expect } from '@playwright/test';
import {
  trackCspViolations, openScreen, openSection, pickFiles, failSaves, expectNoAxeViolations,
} from './helpers.js';
import { seedApp } from './seed.js';
import { emptyState } from '../../src/changes.js';
import { accountA } from '../unit/pipeline.js';

const ORDER = ['Bank A current', 'bank B joint', 'Card one', 'A savings', 'Another card'];
const MOVED = ['bank B joint', 'Card one', 'A savings', 'Bank A current', 'Another card'];

/**
 * The accounts in ORDER, each but the last with a statement for January 2026. IndexedDB returns
 * them by id, which is the reverse of ORDER.
 * @param {Partial<Account>} [savings] extra fields for A savings
 * @returns {State}
 */
function fiveAccounts(savings = {}) {
  /** @param {string} id @param {Account['kind']} kind @param {string} name @returns {Account} */
  const account = (id, kind, name) => ({ id, name, currency: 'GBP', kind, repaymentBucketIds: [] });
  const state = emptyState();
  state.accounts = [
    account('a5', 'bank', 'Bank A current'),
    account('a4', 'bank', 'bank B joint'),
    account('a3', 'card', 'Card one'),
    { ...account('a2', 'savings', 'A savings'), ...savings },
    account('a1', 'placeholder', 'Another card'),
  ];
  state.batches = state.accounts.filter((a) => a.kind !== 'placeholder').map((a) => ({
    id: `batch-${a.id}`, importId: `import-${a.id}`, accountId: a.id, fileName: `${a.id}.csv`, fileHash: `hash-${a.id}`,
    importedAt: '2026-02-01T12:00:00.000Z', rowCount: 0, coversFrom: '2026-01-01', coversTo: '2026-01-31',
  }));
  return state;
}

/** @param {Page} page */
const bankAKind = (page) => page.getByLabel('Kind for Bank A current', { exact: true });

/** @param {Page} page @param {string[]} names */
async function expectMonthsCovered(page, names) {
  await openSection(page, 'Months covered');
  await expect(page.getByRole('table', { name: 'Months covered, 2026', exact: true }).getByRole('rowheader')).toHaveText(names);
}

/** @param {Page} page @param {string[]} names */
const expectYourAccounts = (page, names) => expect(page.locator('#screen').getByRole('heading', { level: 4 })).toHaveText(names);

test.beforeEach(async ({ page }) => { await trackCspViolations(page); });
test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => /** @type {any} */ (window).__csp)).toEqual([]);
});

test('Months covered and Your accounts list accounts by kind, then name', async ({ page }) => {
  await seedApp(page, fiveAccounts());
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await openScreen(page, 'Accounts');
    await expectMonthsCovered(page, ORDER);
    await expectNoAxeViolations(page);
    await openSection(page, 'Your accounts');
    await expectYourAccounts(page, ORDER);
    await expectNoAxeViolations(page);
  }
});

test('changing a kind moves the account and keeps focus on its Kind menu', async ({ page }) => {
  await seedApp(page, fiveAccounts());
  await openScreen(page, 'Accounts');
  await openSection(page, 'Your accounts');
  await bankAKind(page).focus();
  await bankAKind(page).selectOption({ label: 'Savings' });
  await expectYourAccounts(page, MOVED);
  await expect(bankAKind(page)).toHaveValue('savings');
  await expect(bankAKind(page)).toBeFocused();
  await expect(bankAKind(page)).toBeInViewport();
  await expectMonthsCovered(page, MOVED);
});

test('a kind change that fails to save leaves the account where it was', async ({ page }) => {
  await seedApp(page, fiveAccounts());
  await openScreen(page, 'Accounts');
  await openSection(page, 'Your accounts');
  await failSaves(page);
  await bankAKind(page).selectOption({ label: 'Savings' });
  await expect(bankAKind(page)).toHaveValue('bank');
  await expectYourAccounts(page, ORDER);
});

test('the import picker lists the account that matches the file first', async ({ page }) => {
  await seedApp(page, fiveAccounts({ mapping: accountA().mapping }));
  await openScreen(page, 'Accounts');
  await pickFiles(page, ['bank-a-current.csv']);
  await expect(page.getByRole('group', { name: 'Which account is this?' }).locator('label')).toHaveText([
    'A savings (matches these columns)', 'Bank A current', 'bank B joint', 'Card one', 'Another card (placeholder)', 'New account',
  ]);
});
