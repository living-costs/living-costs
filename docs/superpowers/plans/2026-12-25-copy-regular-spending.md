# Copy Regular spending Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A button beside Typical month's Regular spending heading copies each category and its monthly amount, ready to paste into a spreadsheet.

**Architecture:** A pure function in a new `src/spreadsheet.js` turns the table's rows into tab-separated text. `src/ui/typical.js` adds the button and status message, and writes the text with `navigator.clipboard.writeText` on click.

**Tech Stack:** Plain ES modules with JSDoc types, `node:test`, Playwright with axe. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-25-copy-regular-spending-design.md`

## Global Constraints

- No network code, runtime dependencies, URLs or HTML-string APIs. Build DOM with `h()`.
- Never run `npm install` or `npm ci`.
- No stored data change, and `DATA_VERSION` stays the same.
- Test data is made up. Nothing from `fixtures/` goes in code, tests, docs or commits.
- Exact copy: `Copy for a spreadsheet`; `Copied 14 categories.` (`Copied 1 category.` for one); `Couldn't copy. Your browser blocked access to the clipboard.`
- Work only in this worktree. End commit messages with the session's `Co-Authored-By` line.

## Review Focus

- A name starting with `"` must not swallow later rows when pasted (Task 1).
- Names that differ only in case must keep a fixed order whatever order they arrive in (Task 1).
- Amounts of 1,000 or more must have no thousands separator, or they may paste as text (Task 1).
- A failed copy must replace an earlier "Copied" message, not leave it showing (Task 2).
- A browser with no `navigator.clipboard` must show the failure message, not throw (Task 2).

---

### Task 1: Build the text

**Files:**
- Create: `src/spreadsheet.js`
- Test: `tests/unit/spreadsheet.test.js`

**Interfaces:**
- Consumes: `Row` from `src/typical.js`; `decimalString(minor, exponent)` (drops the sign) and `currencyExponent(currency)` from `src/money.js`; `compareNames` and `cmp` from `src/order.js`.
- Produces: `spreadsheetText(rows: Row[], currency: string): { text: string, count: number }`. `count` is the number of categories, without the header. `rows` is not mutated.

- [ ] **Step 1: Write the failing tests**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spreadsheetText } from '../../src/spreadsheet.js';

/** @returns {import('../../src/typical.js').Row} */
const row = (/** @type {string} */ name, /** @type {number} */ perMonth, extra = {}) =>
  ({ categoryId: `id-${name}`, name, budgetType: 'variable', perMonth, perYear: perMonth * 12, ...extra });
const lines = (/** @type {any[]} */ rows, currency = 'GBP') => spreadsheetText(rows, currency).text.split('\n');

test('a header, then rows by name whatever order they arrive in', () => {
  const rows = [row('Housing', 123456), row('groceries', 41250), row('Council tax', 18000)];
  assert.deepEqual(spreadsheetText(rows, 'GBP'), {
    text: 'Category\tPer month\nCouncil tax\t180.00\ngroceries\t412.50\nHousing\t1234.56', count: 3,
  });
  assert.equal(rows[0].name, 'Housing');
});

test('names that differ only in case keep one order', () => {
  const a = row('Gifts', 100);
  const b = row('gifts', 200);
  assert.deepEqual(lines([a, b]), lines([b, a]));
});

test('negative amounts, zero, and currencies without two places', () => {
  assert.deepEqual(lines([row('A', -500), row('B', 0)]).slice(1), ['A\t-5.00', 'B\t0.00']);
  assert.equal(lines([row('A', 1234)], 'JPY')[1], 'A\t1234');
  assert.equal(lines([row('A', 1234)], 'KWD')[1], 'A\t1.234');
});

test('rows only in the compared month are left out', () => {
  assert.equal(spreadsheetText([row('A', 100, { month: 300 }), row('B', 0, { month: 5, monthOnly: true })], 'GBP').text,
    'Category\tPer month\nA\t1.00');
  assert.equal(spreadsheetText([row('B', 0, { month: 5, monthOnly: true })], 'GBP').count, 0);
});

test('awkward names stay in one text cell', () => {
  const cell = (/** @type {string} */ name) => lines([row(name, 100)])[1];
  for (const c of ['=', '+', '-', '@']) assert.equal(cell(`${c}SUM(A1)`), `'${c}SUM(A1)\t1.00`);
  assert.equal(cell('Food\tand\r\ndrink'), 'Food and drink\t1.00');
  assert.equal(cell('\t=1+1'), "'=1+1\t1.00");
  assert.equal(cell('"Fun" money'), '"""Fun"" money"\t1.00');
  assert.equal(cell('The "fun" fund'), 'The "fun" fund\t1.00');
});
```

- [ ] **Step 2: Run them.** `node --test tests/unit/spreadsheet.test.js`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `spreadsheetText` in `src/spreadsheet.js`**

Drop `monthOnly` rows, sort a copy with `compareNames` then `cmp` on `categoryId`, and join lines with `\n`, with no trailing newline. Clean each name in this order: turn each run of tabs and line breaks into one space, trim, then prefix `'` if it starts with `=`, `+`, `-` or `@`, or else quote it if it starts with `"`.

- [ ] **Step 4: Run again**, together with `npm run types` and `npm run banned`. Expected: all pass.

- [ ] **Step 5: Commit** both files: `Build spreadsheet text for Regular spending`.

### Task 2: The button

**Files:**
- Modify: `src/ui/typical.js` (`render`'s `tables` list, `rowsTable`, a new `copyControls`)
- Modify: `styles.css` (beside `.view-heading`, line 168)
- Modify: `CLAUDE.md` (In scope), `docs/superpowers/specs/2026-11-04-living-costs-design.md` (Typical month, Layout)
- Test: `tests/e2e/typical-copy.spec.js`

**Interfaces:**
- Consumes: `spreadsheetText(rows, currency)` from Task 1; `plural` from `src/ui/form.js`.
- Produces: nothing for later tasks.

- [ ] **Step 1: Write the failing browser tests**

A serial spec with one shared page, set up as in `typical-compare.spec.js` (including the CSP check in `afterAll`), with `context.grantPermissions(['clipboard-read', 'clipboard-write'])`.

```js
const button = () => page.getByRole('button', { name: 'Copy for a spreadsheet', exact: true });
const status = () => page.locator('section[aria-labelledby="typical-living"]').getByRole('status');
const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
const FAILED = "Couldn't copy. Your browser blocked access to the clipboard.";
/** The table's name and typical amount cells, as the copied text should have them. */
const fromTable = async () => {
  const rows = await page.getByRole('table', { name: 'Regular spending', exact: true }).locator('tbody tr')
    .evaluateAll((trs) => trs.map((r) => [r.querySelector('th')?.textContent ?? '',
      (r.querySelectorAll('td')[2].textContent ?? '').replace(/[£,]/g, '')]));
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
  await button().click();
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
```

If the fixture has a month-only Regular spending row for Oct 2026, filter it out of `fromTable` by its name: such names have no button in their `th`, but neither do savings-account rows.

- [ ] **Step 2: Run them.** `npx playwright test tests/e2e/typical-copy.spec.js`. Expected: FAIL, no button.

- [ ] **Step 3: Implement**

- `copyControls(rows: Row[], currency: string): HTMLElement | null` in `src/ui/typical.js`. Null when `count` is 0. Otherwise a `div.heading-actions` with a `button.secondary` (`type="button"`, `data-focus-key="typical-copy"`) and an empty `p[role=status]`. On click: set the status to `''`, then `await navigator.clipboard.writeText(text)` inside `try`, so a missing API is caught too. Set the status with `textContent` and don't redraw.
- `rowsTable` gains a last optional parameter `beside: HTMLElement | null`. When given, the `h3` and `beside` go in a `div.view-heading`; otherwise the `h3` is as now. Only Regular spending passes it.
- `styles.css`: `.view-heading .heading-actions p { margin: 0; }`, `align-items: center` on `.heading-actions`, and the comment above `.view-heading` mentions this use.
- `CLAUDE.md`, In scope, after the Typical month lines: `- Copy Typical month's Regular spending (category and per month) for pasting into a spreadsheet`
- Main design, after the Main table bullet: a **Copy for a spreadsheet** bullet saying what is copied, that it is alphabetical, and linking `2026-12-25-copy-regular-spending-design.md`.

- [ ] **Step 4: Run the new spec again.** Expected: 4 passed.

- [ ] **Step 5: Run every check at once**

```bash
npm run banned & npm test & npm run types & npm run e2e & wait
```

Expected: no banned patterns, no type errors, and all unit and browser tests pass. Read each result, because `wait` hides exit codes.

- [ ] **Step 6: Commit**: `Typical month: copy Regular spending for a spreadsheet`.

## By hand, for the owner

Paste into a real Google Sheet. Check that amounts arrive as numbers, and that made-up categories named `=1+1` and `"Fun" money` arrive as text without disturbing other rows.
