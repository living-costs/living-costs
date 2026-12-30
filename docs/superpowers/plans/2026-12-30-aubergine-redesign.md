# Aubergine Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every screen the approved Aubergine look, with one main action per view and one job on show at a time.

**Architecture:** `styles.css` is rewritten around new colour tokens and a few shared parts. Four small modules hold what several screens need: dropdown wrapping and file buttons (in `form.js`), month bars, section tabs, and shown bucket names. Each screen's render code then changes on its own. Nothing outside `src/ui/` changes except three pure helpers and one tuning value.

**Tech Stack:** Plain ES modules with JSDoc types, one stylesheet, `node:test`, Playwright with axe. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-30-aubergine-redesign-design.md`. Read it with this plan. The mockup is `.superpowers/brainstorm/27206-1798651345/content/aubergine-v2.html` in the main checkout; the spec wins where they differ.

## Global Constraints

- No network code, runtime dependencies, URLs, images or HTML-string APIs. Build DOM with `h()`. `h()` refuses `style`; set sizes with `el.style.prop`.
- The CSP, `tools/check-banned.js`, `DATA_VERSION`, stored data and backups don't change.
- Never run `npm install` or `npm ci`.
- Test data is made up. Nothing from `fixtures/` goes in code, tests, docs or commits.
- Colours are the spec's table, as `light-dark()` pairs at the top of `styles.css`. No other rule names a hex colour.
- Yellow (`--attention`) means a suggestion is waiting, and nothing else. The nav dots stay `currentColor`.
- WCAG 2.2 A and AA by axe in both themes, 3px focus outline, 32px targets (24px for nav group buttons), no sideways page scroll at 320px, nothing shown by colour alone.
- Keep every existing `data-focus-key`, `aria-live`, `role="status"` and `role="alert"` unless a task says otherwise. Focus after a redraw must land where it does today.
- Text the app shows is copied from the spec. Raw statement text is never changed.
- When a test pins old wording or structure, change it to the new one. Delete a test only if what it covers is gone, and list it in the PR description.
- Work only in this worktree. End commit messages with the session's `Co-Authored-By` line.
- Prefix long runs with `caffeinate -i`.

## Review Focus

- The category explorer's month totals are signed, and spending is **negative** there. Treating "below zero" as a refund would turn every bar into a stub (Task 5).
- Picking "Use bucket's category" on a row that already uses it changes nothing in the store, so the dropdown would be left showing the long wording (Task 8).
- With many categories ticked, the summary card grows taller than the window, and a sticky card's lower half can't be reached (Task 3).
- Undoing a statement in Your accounts while an import is part-way through must not import against stale data (Task 12).
- Two buckets whose stored names differ only by case, or a name of only symbols or accented letters, must still show sensibly (Task 4).

## Pull requests

| PR | Tasks | Branch |
|---|---|---|
| 1 Foundations | 1, 2 | the current branch, with the spec and this plan |
| 2 Typical month | 3 | `aubergine-2-typical` |
| 3 Categorise | 4, 5, 6 | `aubergine-3-categorise` |
| 4 Lists | 7, 8, 9 | `aubergine-4-lists` |
| 5 Section tabs | 10, 11, 12, 13 | `aubergine-5-tabs` |

At the end of each PR:

- [ ] Run `caffeinate -i npm run check`. Expected: all four checks pass.
- [ ] Look at each changed screen in light and dark at 1280 × 800 and at 320px, against the mockup.
- [ ] Update what the PR changes in `docs/superpowers/specs/2026-11-04-living-costs-design.md`. PR 1 replaces the "Style" bullet under "Look and accessibility follow Mortgage Split" with a pointer to the redesign spec, and keeps the other bullets.
- [ ] Push and open the PR once the owner says so. Start the next branch from `origin/main` after it is merged.

---

## PR 1: Foundations

### Task 1: Colours, header, buttons, cards and tables

**Files:**
- Modify: `styles.css` (whole file), `src/ui/form.js` (`help`), and the class of name and row buttons in `src/ui/{typical,buckets,categories,category-view,category-explorer,transfers,accounts}.js`; `src/ui/backup.js` (destructive buttons)
- Test: `tests/e2e/theme.spec.js`, `tests/e2e/a11y.spec.js`

**Interfaces:**
- Produces CSS tokens: `--head --head-ink --head-line --head-label --page --surface --ink --muted --line --control --accent --on-accent --soft --bar --danger --attention --attention-ink`.
- Produces button classes: none (solid, the one main action), `secondary` (outlined), `link` (plain bold text), `danger` (red outline).
- Produces `.card`, `.detail` (a muted second line in a cell), `.titlebar` (title left, extras right), `.toolbar` (one line of filters).

- [ ] **Step 1: Write the failing tests** in `theme.spec.js`

```js
test('Aubergine colours in both themes', async ({ page }) => {
  await page.goto('./');
  const colours = () => page.evaluate(() => [document.body, document.querySelector('header')]
    .map((el) => getComputedStyle(el).backgroundColor));
  await page.getByRole('button', { name: 'Light', exact: true }).click();
  expect(await colours()).toEqual(['rgb(248, 244, 248)', 'rgb(58, 28, 64)']);
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  expect(await colours()).toEqual(['rgb(24, 17, 27)', 'rgb(44, 23, 49)']);
});
```

  In `a11y.spec.js`, run each screen's axe check in Light and in Dark, by looping over the two theme buttons inside the existing test.

- [ ] **Step 2: Run them.** `npx playwright test theme a11y`. Expected: the colour test fails.
- [ ] **Step 3: Rewrite `styles.css`.** Fixed choices:
  - Font: `"Avenir Next", system-ui, -apple-system, "Segoe UI", sans-serif`, with `font-variant-numeric: tabular-nums` on `.num`, `dd` and month cells.
  - Width: `padding-inline: max(1rem, (100% - 74rem) / 2)` on `header`, `#notices`, `main` and `.site-footer`, so no wrapper elements are needed. The header's background stays full width.
  - Cards: 10px radius, 1px `--line`, no shadow, 1.5rem padding (1rem below 30rem).
  - The current tab has the page's background and no border. Header focus outlines use `--head-ink`.
  - `.help` loses its bar and ⓘ, and is muted 0.93rem text.
  - Headings: h2 1.6rem, h3 1.15rem, h4 0.95rem, all weight 600.
  - `tr:hover` in `tbody` uses `--soft`.
- [ ] **Step 4: Change button classes.** Names that open something, sort headings, and the row actions Undo, Rename, Skip this month, Stop reminding and Not a transfer become `link` (`link name` where `name` is used now). Categories' Delete becomes `link danger`. Clear categorisation and Delete loaded data become `danger`.
- [ ] **Step 5: Run `caffeinate -i npm run check`.** Expected: PASS after updating tests that pinned `secondary` or `.help` geometry. The dot contrast test in `backup-dot.spec.js` must pass unchanged.
- [ ] **Step 6: Commit** "Aubergine: colours, header, buttons, cards and tables".

### Task 2: Dropdowns

**Files:**
- Modify: `src/ui/form.js`, `styles.css`, and every `h('select'` not passed to `field()`: `typical.js`, `counts-as.js`, `buckets.js`, `categories.js`
- Test: `tests/e2e/a11y.spec.js`

**Interfaces:**
- Produces, in `form.js`: `selectBox(select: HTMLElement): HTMLElement`, a `span.select-box` holding the select. `field()` calls it itself when its control is a select, so callers keep passing and reading the select.

- [ ] **Step 1: Write the failing test.** In the per-screen a11y test:

```js
expect(await page.evaluate(() => [...document.querySelectorAll('select')]
  .filter((s) => !s.parentElement?.classList.contains('select-box')).length)).toBe(0);
```

- [ ] **Step 2: Run it.** `npx playwright test a11y`. Expected: FAIL on Typical month.
- [ ] **Step 3: Implement.** The select has `appearance: none` and 2.1rem right padding. The chevron is `.select-box::after`: a 0.45rem box with 2px right and bottom borders in `--muted`, rotated 45°, `pointer-events: none`. Remove the old gradient triangles. In a table the select's border is transparent until the row is hovered or the select has focus. A disabled select's chevron is at half opacity.
- [ ] **Step 4: Run `caffeinate -i npm run check`.** Expected: PASS.
- [ ] **Step 5: Commit** "Aubergine: a drawn chevron on every dropdown". Then finish PR 1.

---

## PR 2: Typical month

### Task 3: Typical month

**Files:**
- Modify: `src/ui/typical.js`, `styles.css`
- Test: `tests/unit/typical-ui.test.js`, `tests/e2e/typical*.spec.js`

**Interfaces:**
- Produces: `export function typeText(r: Row, money: (minor: number) => string): string`.

- [ ] **Step 1: Write the failing unit tests**

```js
const money = (m) => `£${(m / 100).toFixed(2)}`;
test('typeText', () => {
  assert.equal(typeText({ budgetType: 'fixed' }, money), 'Fixed');
  assert.equal(typeText({ budgetType: 'annual', perYear: 180000 }, money), 'Annual');
  assert.equal(typeText({ budgetType: 'variable', range: [65014, 89840] }, money), 'Variable, £650.14–£898.40');
  assert.equal(typeText({ budgetType: 'variable', range: [4720, 4720] }, money), 'Variable, £47.20');
});
```

- [ ] **Step 2: Write the failing browser tests** in `typical.spec.js`, on the fixture app at 1280 × 800:
  - `the summary stays in view`: scroll to the bottom of Regular spending; `.summary-panel`'s top is between 0 and 40px.
  - `a tall summary can be reached`: tick every category at 1280 × 720 and scroll the page to the end of Regular spending. Focus the last button in the card; its box is inside the window.
  - `a short window doesn't pin the summary`: at 1280 × 500, after the same scroll, the card's bottom is above the window.
  - `comparing puts the summary above the tables`: choose a month in Compare with; the panel's bottom is above the Regular spending heading's top.
  - `no separate uncategorised line`: `#typical-uncategorised` has count 0, and the `uncategorised` part still opens.
- [ ] **Step 3: Run them.** `npm test` and `npx playwright test typical`. Expected: the new ones fail.
- [ ] **Step 4: Implement.**
  - One `div.titlebar`: `#typical-window` reads "12 complete months", and the From, to, Compare with and Latest controls sit on the right. The no-complete-months wording is unchanged.
  - `div.typical-layout` holds the summary and a `div` of tables, as a grid of 21rem and the rest. When comparing, it gets class `comparing` and is one column.
  - From 60rem wide and 44rem tall, the summary is `position: sticky; top: 1rem; max-height: calc(100vh - 2rem); overflow-y: auto`. Otherwise it is static.
  - Labels start with a capital: "Contributions from others" (shown as a minus amount), "Your share", "Saved", "One-offs ›", "Uncategorised ›", "Ignored ›", "Not accounted for". The › is `aria-hidden`.
  - `details` with the summary "What is 'not accounted for'?" and: "The gap between a typical month and your actual months, and money in accounts you don't track."
  - The Type column goes. `typeText` is a `span.detail` under the name. `alignColumns` still lines the tables up.
  - Each table and One-offs is a `.card`.
- [ ] **Step 5: Run `caffeinate -i npm run check`.** Expected: PASS, with every amount in the existing Typical month tests unchanged.
- [ ] **Step 6: Commit** "Aubergine: Typical month". Then finish PR 2.

---

## PR 3: Categorise

### Task 4: Bucket names in ordinary case

**Files:**
- Create: `src/bucket-name.js`, `tests/unit/bucket-name.test.js`
- Modify: `src/tuning.js` (`keepCapitals`), `tests/unit/tuning.test.js`, `tests/e2e/helpers.js`, and every place a bucket's name is **shown**: `src/ui/{buckets,categorise,transactions,category-view,category-explorer,transfers,import}.js`

**Interfaces:**
- Produces: `shownName(bucket: {displayName: string, keys: string[]}, keepCapitals: string[]): string`.
- Produces, in `tuning.js`: `keepCapitals: ['EE', 'IKEA', 'UK', 'BBC', 'AA', 'EDF', 'EON', 'ASDA', 'RAC', 'DIY', 'USA']`, with a comment saying what it is for.
- Produces, in e2e `helpers.js`: `shown(name: string): string`, the same rule for a bucket still named after its key.

- [ ] **Step 1: Write the failing tests**

```js
const show = (displayName, keys = [displayName]) => shownName({ displayName, keys }, ['EE', 'IKEA']);
test('statement text is shown in ordinary case', () => {
  assert.equal(show('TESCO STORES'), 'Tesco Stores');
  assert.equal(show('AMAZON.CO.UK'), 'Amazon.co.uk');
  assert.equal(show('(NO DESCRIPTION)'), '(No Description)');
  assert.equal(show('CAFÉ ÉTOILE'), 'Café Étoile');
});
test('some words stay in capitals', () => {
  assert.equal(show('HMRC PAYE'), 'HMRC Paye');
  assert.equal(show('SAINSBURYS S/MKT'), 'Sainsburys S/MKT');
  assert.equal(show('EE LIMITED'), 'EE Limited');
  assert.equal(show('IKEA'), 'IKEA');
  assert.equal(show('M25 SERVICES'), 'M25 Services');
  assert.equal(show('J DOE'), 'J Doe');
});
test('a name the user typed is left alone', () => {
  assert.equal(show('MY SHOP', ['TESCO STORES']), 'MY SHOP');
  assert.equal(show('Tesco stores', ['TESCO STORES']), 'Tesco stores');
});
test('a name with no letters is left alone', () => assert.equal(show('--'), '--'));
```

- [ ] **Step 2: Run them.** `node --test tests/unit/bucket-name.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Return `displayName` unless it is in `keys`. Otherwise treat each space-separated word alone. Keep it if it has a digit, is in `keepCapitals`, or has no A, E, I, O, U or Y once accents are removed (NFD). Else lower-case it and capitalise its first letter.
- [ ] **Step 4: Use it wherever a name is shown,** including `aria-label`s, option text, the merge dialog, flagged reasons and import messages. Keep the stored name for sorting, searching, ids, `mergeBuckets` and prefilled inputs. Pure modules outside `src/ui/` don't change.
- [ ] **Step 5: Update the browser tests** to look buckets up with `shown()`. Searching "tesco" and "TESCO" must both still find the bucket.
- [ ] **Step 6: Run `caffeinate -i npm run check`.** Expected: PASS.
- [ ] **Step 7: Commit** "Show bucket names in ordinary case".

### Task 5: Month bars

**Files:**
- Create: `src/month-bars.js`, `tests/unit/month-bars.test.js`
- Modify: `src/ui/month-grid.js`, `src/money.js`, `styles.css`
- Test: `tests/unit/money.test.js`, `tests/e2e/{categorise,category-view,category-explorer,typical-parts}.spec.js`

**Interfaces:**
- Consumes: `monthGrid(o)`, whose parameters don't change except `currency: string`, added for the rounded label. Its three callers pass it.
- Produces: `barShares(series: {cells: {total: number|null}[]}[]): (number|null)[][]`. For each cell, 0 to 1 of the largest bar, or `null` for no bar (not covered, or the opposite direction).
- Produces, in `money.js`: `formatWhole(minor: number, currency: string): string`.

- [ ] **Step 1: Write the failing unit tests**

```js
const s = (...totals) => ({ cells: totals.map((total) => ({ total })) });
test('bars share one scale across accounts', () =>
  assert.deepEqual(barShares([s(100, 50), s(25, null)]), [[1, 0.5], [0.25, null]]));
test('spending below zero still draws bars', () =>
  assert.deepEqual(barShares([s(-100, -50, 20)]), [[1, 0.5, null]]));
test('a refund month has no bar', () => assert.deepEqual(barShares([s(100, -30)]), [[1, null]]));
test('all zero', () => assert.deepEqual(barShares([s(0, 0)]), [[0, 0]]));

test('formatWhole', () => {
  assert.equal(formatWhole(96030, 'GBP'), '£960');
  assert.equal(formatWhole(-1250, 'GBP'), '-£13');
  assert.equal(formatWhole(30, 'GBP'), '<£1');
  assert.equal(formatWhole(0, 'GBP'), '£0');
  assert.equal(formatWhole(1234, 'JPY'), 'JP¥1,234');
});
```

  The main direction is the sign with the larger absolute total over all cells. Halves round away from zero. `formatWhole(-30, 'GBP')` is `<£1` too.

- [ ] **Step 2: Write the failing browser tests.** On the Categorise card used by the existing Each month test (`categorise.spec.js:253`), June's button has the accessible name `Jun 2026 £960.30, unusual`, shows `£960`, and shows `£960.30` after `hover()` and after `focus()`. In One-offs (signed totals), January's bar is taller than 20px.
- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement.**
  - Each button has an `aria-label` of month, exact amount, and `, unusual` or `, part covered`. Inside, all `aria-hidden`: the rounded amount, `span.month-bar` with its height set through `el.style.height` (up to 3rem), and the short month. The year shows under the first month and each January.
  - The exact amount is a `span.exact` shown on `:hover` and `:focus-visible`, over the cell, so nothing moves.
  - Not covered: no button, dashed outline, "Not covered". Unusual: an outlined bar and bold amount. Part covered: hatched bar with "part". No bar but a total: an outlined stub 4px high. Pressed: a `--soft` background and 2px `--accent` outline.
  - Keep `.month-cells`, `aria-pressed`, focus keys and sideways scrolling inside `.month-grid`.
- [ ] **Step 5: Update tests** that read `textContent` for the amount to read the accessible name.
- [ ] **Step 6: Run `caffeinate -i npm run check`.** Expected: PASS.
- [ ] **Step 7: Commit** "Months as bars".

### Task 6: The Categorise card

**Files:**
- Modify: `src/categories.js`, `src/ui/categorise.js`, `styles.css`
- Test: `tests/unit/categories.test.js`, `tests/e2e/categorise.spec.js`, `tests/e2e/suggestions.spec.js`

**Interfaces:**
- Consumes: `shownName` (Task 4), `monthGrid` (Task 5), `orderedCategories`, `compareNames`.
- Produces: `categoryGroups(categories: Category[], keys: number): {id: string, title: string, items: {category: Category, key: string|null}[]}[]`. `categories` is in position order, and the first `keys` of them get `'1'` to `'9'` then `'0'`.

- [ ] **Step 1: Write the failing unit tests**

```js
const c = (id, kind, budgetType) => ({ id, name: id, kind, budgetType, position: 0 });
test('categoryGroups', () => {
  const groups = categoryGroups([c('Zoo', 'spend', 'variable'), c('Rent', 'spend', 'fixed'),
    c('Bus', 'spend', 'variable'), c('Art', 'spend', 'variable'), c('Pay', 'income', 'fixed'),
    c('Skip', 'ignore'), c('Move', 'transfer')], 2);
  assert.deepEqual(groups.map((g) => [g.title, g.items.map((i) => i.category.id + (i.key ?? ''))]), [
    ['Variable spending', ['Zoo1', 'Art', 'Bus']],
    ['Fixed spending', ['Rent2']],
    ['Income and contributions', ['Pay']],
    ['Not counted', ['Move', 'Skip']],
  ]);
});
test('every default category is in exactly one group', () => {
  const list = defaults.map((d, position) => ({ ...d, position }));
  const ids = categoryGroups(list, 10).flatMap((g) => g.items.map((i) => i.category.id));
  assert.deepEqual([...ids].sort(), list.map((d) => d.id).sort());
});
```

  Group ids and order: `variable` "Variable spending", `annual` "Annual spending", `fixed` "Fixed spending", `oneoff` "One-off spending", `saving` "Savings", `income` "Income and contributions", `ignored` "Not counted". A spend category with no budget type is variable. Empty groups are left out.

- [ ] **Step 2: Write the failing browser tests**
  - `every category is visible at once`: at 1280 × 800 with one account and the default categories, every category button is within the window without scrolling.
  - `a suggestion can be accepted from the question`: "Looks like" and the name show beside Accept; clicking it assigns the category and moves to the next card.
  - `progress`: `#categorise-progress` reads "99% categorised" and "3 buckets left" on the fixture app.
  - The existing number-key and Enter tests must pass without changes to what they press.
- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement.**
  - `#card` stays the focusable section with the key handler, and loses its own card style. Inside it are: the bucket card (name, summary line, months, examples, Skip for now, Stop here), the question card, then one `.card` for each of the related, unusual, repeating and flagged parts that has something.
  - The bucket card is two columns: name, summary and months; actions and examples. A pressed month's transactions go below, full width.
  - Question card: "What is this for?", the suggestion with a solid Accept (`data-focus-key="card-accept"`), then New category…. Its form opens in this card.
  - Groups are `role="group"` labelled by an h4, in four columns: variable (itself two columns), annual, fixed with one-off and savings, then income with not counted. Two columns below 60rem, one below 30rem. DOM order is group order.
  - Buttons keep `cat-<id>` focus keys, `aria-keyshortcuts`, the tooltip and its description. The number is a `span.key`. The suggested one is yellow and ends with visually hidden " Suggested".
  - Progress: percent, an `aria-hidden` bar, and buckets left. Without a percent, only buckets left.
- [ ] **Step 5: Run `caffeinate -i npm run check`.** Expected: PASS.
- [ ] **Step 6: Commit** "Aubergine: Categorise". Then finish PR 3.

---

## PR 4: Lists

### Task 7: Buckets

**Files:**
- Modify: `src/ui/buckets.js`, `src/ui/form.js` (`field`), `src/ui/category-filter.js`, `styles.css`
- Test: `tests/e2e/{buckets,buckets-category,suggestions}.spec.js`, `tests/e2e/helpers.js` (`setBucketCategory`)

**Interfaces:**
- Produces: `field(label, control, { hint, error, quiet })`. `quiet: true` makes the label visually hidden. `categoryFilterField` takes and passes on `quiet`.

- [ ] **Step 1: Write the failing browser tests**
  - `the merge bar shows once something is ticked`: with nothing ticked there is no Merge… button; with one, "1 bucket selected" and a disabled Merge…; with two, it is enabled; Clear unticks all, hides the bar and puts focus on the search box.
  - `a suggestion can be swapped for another category`: the row has the chip, Accept and "Choose another category for …" but no dropdown. Clicking Choose another shows the dropdown with focus, and choosing saves it.
  - `accepting under Suggested moves to the next row`: focus lands on the next row's Accept.
- [ ] **Step 2: Run them.** `npx playwright test buckets suggestions`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Titlebar with "Totals for Nov 2025 to Oct 2026", then a card with one `.toolbar`: search (placeholder "Search names and statement text"), Show, Category. All three labels are quiet.
  - The selected-count `aria-live` line is always in the document, and empty when nothing is ticked, so changes are announced.
  - `ui.choosing: string|null` holds the bucket whose dropdown replaces its chip. It clears on a choice, on reset and when the bucket goes.
  - `focusRow(id)` focuses the row's dropdown, or its Accept when there is no dropdown. Use it wherever `focusKey(categoryKey(…))` is used now.
  - The Suggested column goes. The empty option reads "Choose a category".
  - The sorted heading shows ↑ or ↓, `aria-hidden`; `aria-sort` stays.
- [ ] **Step 4: Update `setBucketCategory`** to click "Choose another category for …" first when it is there.
- [ ] **Step 5: Run `caffeinate -i npm run check`.** Expected: PASS.
- [ ] **Step 6: Commit** "Aubergine: Buckets".

### Task 8: Transactions and Counts as

**Files:**
- Modify: `src/ui/transactions.js`, `src/ui/counts-as.js`, `styles.css`
- Test: `tests/e2e/{transactions,transactions-category,category-view,categorise}.spec.js`

**Interfaces:**
- Consumes: `field(…, { quiet })` (Task 7), `selectBox` (Task 2), `shownName` (Task 4).
- `countsAsCell` and `renderTransactionList` keep their signatures.

- [ ] **Step 1: Write the failing browser tests** in `transactions.spec.js`

```js
const checked = (select) => select.locator('option:checked');
test('the bucket decides: only the category shows', async () => {
  await expect(checked(tesco)).toHaveText('Groceries');
  await expect(tescoRow.locator('.note')).toHaveCount(0);
});
test('picking the bucket category again keeps the short wording', async () => {
  await tesco.selectOption({ label: "Use bucket's category (Groceries)" });
  await expect(checked(tesco)).toHaveText('Groceries');
  await expect(tesco).toBeFocused();
});
```

  Set `tesco` and `tescoRow` up as the file's other tests find rows. Also:
  - a moved row shows "Moved by you, bucket is Groceries", or "Moved by you, bucket is uncategorised"
  - a split shows "Split: Gifts £20.00, Shopping £26.20" as its choice and "Split by you" below
  - an uncategorised row reads "Choose a category"
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Follow the existing `SPLIT_NOW` pattern. A row whose bucket decides selects a hidden option `@bucket-now` that reads as the category's name, or "Choose a category". `@bucket` stays in the list with its long wording.
  - `choose()` calls `app.rerender()` when the choice changes nothing, so the short wording comes back.
  - The note is a visible `span.detail.note` for override and split. For bucket and none, the source stays as visually hidden text, still linked by `aria-describedby`.
  - Transfer rows show muted "Transfer" once.
  - One `.toolbar`: search (placeholder "Text, amount (60.69) or date (24/09)"), Category and Bucket with quiet labels, From and to with visible labels. The count goes in the Transactions titlebar, and above the table in other lists.
  - The Account column goes; the account is a `span.detail` under the description.
- [ ] **Step 4: Run `caffeinate -i npm run check`.** Expected: PASS.
- [ ] **Step 5: Commit** "Aubergine: Transactions".

### Task 9: Categories

**Files:**
- Modify: `src/ui/categories.js`, `styles.css`
- Test: `tests/e2e/categories.spec.js`

- [ ] **Step 1: Write the failing browser tests**
  - `the list is grouped by kind`: row group headings read Spend, Income, Contribution, Saving, Transfer, Ignore, in that order, leaving out empty ones.
  - `changing a kind moves the row and keeps focus`: the category is under its new kind, and its Kind dropdown has focus.
  - `New category opens the form`: the form is not shown at first; the button shows it with focus on Name; adding or cancelling hides it and returns focus to the button.
  - `the guide is folded`: "What do kind and budget type mean?" is closed, and opening it shows both lists.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** One `tbody` for each kind, starting with a `th scope="rowgroup"` row. `ui.newOpen` holds the form's state, and `reset()` closes it. The guide's wording, in place of today's:
  - Spend: "Part of Regular spending. Refunds reduce it." Income: "Salary and other earnings." Contribution: "Money someone else pays towards shared costs. It reduces your share and isn't income." Saving: "Money set aside. Shown as saved, under Remaining. If you import the savings account, choose Savings as its kind on Accounts so transfers to it count." Transfer: "Between your own accounts, and card repayments. Not counted." Ignore: "Anything else you don't want counted. Shown as ignored, under Remaining."
  - Fixed: "Each charge's latest amount, such as rent. Open the category on Typical month to mark a charge Stopped." Variable: "The median month, such as groceries, with a typical range between percentiles 25 and 75." (from tuning) Annual: "The yearly total divided by 12, such as insurance." One-off: "Not expected again. Listed separately, outside regular spending."
- [ ] **Step 4: Run `caffeinate -i npm run check`.** Expected: PASS.
- [ ] **Step 5: Commit** "Aubergine: Categories". Then finish PR 4.

---

## PR 5: Section tabs

### Task 10: Section tabs, file buttons and Backup

**Files:**
- Create: `src/ui/section-tabs.js`
- Modify: `src/ui/form.js`, `src/ui/backup.js`, `styles.css`
- Test: `tests/e2e/backup.spec.js`, `tests/e2e/backup-dot.spec.js`, `tests/e2e/a11y.spec.js`

**Interfaces:**
- Produces: `sectionTabs(o: {label: string, prefix: string, current: string, sections: {id: string, label: string, count?: number}[], onPick: (id: string) => void}): HTMLElement`. A `div.section-tabs` with `role="group"` and `aria-label`, holding buttons with `aria-pressed` and `data-focus-key` of `<prefix>-tab-<id>`. A count above 0 shows as `.count`, and the name becomes "Suggested, 2 suggestions".
- Produces, in `form.js`: `filePicker(o: {label: string, button: string, props: Record<string, unknown>, main?: boolean}): HTMLElement`. A real button that clicks a `hidden` file input whose `aria-label` is `label`. The button carries the focus key, and `main` makes it solid.

- [ ] **Step 1: Write the failing browser tests**
  - `Backup shows one section at a time`: opens on Save. Restore shows only the restore text and button. Start again shows Clear categorisation and Delete all data. After each click, focus is on the clicked tab.
  - `leaving Backup goes back to Save`.
  - `a refused file's errors show under Restore`, with the section still open.
  - `the warning is on Save`: "Backups aren't encrypted, including in Google Drive. The file holds every transaction, with dates, amounts, descriptions and account details."
  - Extend the a11y sweep to visit every section of a screen that has `.section-tabs`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** `reset()` also sets the section to `save`. Status and errors show in the section that made them. Exact copy:
  - Save: "You've made changes since your last backup on 12/12/2026.", "Last backup: 12/12/2026.", or "Not backed up yet."
  - Restore: "Replaces everything in this browser with the backup. Older backups are upgraded." Button: "Choose a backup file…".
  - Clear categorisation: "Removes every decision about your transactions: bucket categories, names and merges, moved and split transactions, transfer decisions, amount rules and card repayments. Keeps your accounts, categories and imported transactions." Button: "Clear…".
  - Delete all data: "Removes everything from this browser." Button: "Delete…". The confirmation messages don't change.
- [ ] **Step 4: Run `caffeinate -i npm run check`.** Expected: PASS.
- [ ] **Step 5: Commit** "Aubergine: section tabs, and Backup".

### Task 11: Transfers

**Files:**
- Modify: `src/ui/transfers.js`, `styles.css`
- Test: `tests/e2e/transfers.spec.js`, `tests/e2e/helpers.js` (`setupFixtureApp`)

**Interfaces:**
- Consumes: `sectionTabs` (Task 10), `shownName` (Task 4).

- [ ] **Step 1: Write the failing browser tests**
  - `four sections`: Suggested (with its count), Confirmed, Not transfers, Cards you don't import; one shows at a time.
  - `confirming the last suggestion`: the section stays on Suggested with "No suggestions.", focus is on its heading, and the count is gone from the tab.
  - `adding a card stays on its section` and shows "Added Other Card."
  - At 320px a pair stacks, with no sideways page scroll.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Section ids: `suggested`, `confirmed`, `rejected`, `cards`. Keep the section state apart from the card form's: `addCardForm` calls today's `reset()` after adding a card, which must not change the section. Split it into `resetForm()` and the exported `reset()`, which does both.
  - Pairs are `li`s: from side, amount with an `aria-hidden` →, to side, actions. Keep the buttons' accessible names and the `nextFocus` behaviour. The h3s stay as visually hidden focus targets.
  - "How do transfers count?" folds out: "Money moving between your own accounts is neither spending nor income, so confirmed transfers are left out of every total. Transfers to or from a Savings account count in Savings."
- [ ] **Step 4: Update `setupFixtureApp`** to open "Cards you don't import" before adding the card.
- [ ] **Step 5: Run `caffeinate -i npm run check`.** Expected: PASS.
- [ ] **Step 6: Commit** "Aubergine: Transfers".

### Task 12: Accounts and import

**Files:**
- Modify: `src/ui/accounts.js`, `src/ui/import.js` (`renderPick`), `src/main.js` (`RESETS`), `styles.css`
- Test: `tests/e2e/{import,statement-reminder}.spec.js`, `tests/e2e/helpers.js` (`pickFiles`, `importFiles`)

**Interfaces:**
- Consumes: `sectionTabs`, `filePicker` (Task 10).
- Produces: `reset(): void` in `accounts.js`, which sets the section to `import` and leaves the import in progress alone. Registered in `RESETS`.

- [ ] **Step 1: Write the failing browser tests**
  - `three sections`: Import, Months covered, Your accounts; one shows at a time.
  - `an import in progress is kept`: on Covered period, visit Your accounts and come back; the step and its dates are still there.
  - `undoing a statement during an import`: get a re-export of a statement already imported to Summary, undo the first import in Your accounts, and come back. The app either shows the existing "Your data changed, so the summary has been updated" note with new counts, or returns to choosing files. Importing then stores each transaction once.
  - `a missing month`: its cell reads "None", and the column heading's accessible name is "Nov 2025".
  - `Ready to import` hides while an import is in progress, as now.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Section ids: `import`, `months`, `accounts`. The tabs stay up during an import. Update the file's opening comment, which says only the flow is shown then.
  - Import: a card with the drop area (its text "Drop CSV files here" and "One account at a time. Nothing is saved until you've checked it."), `filePicker` with label "Choose CSV files" and button "Choose files…", and the Ready to import card beside it when there is one. Its rows read "Imported to 31/10/2026".
  - Months covered: the same data and states as now, with "Missing" shown as "None".
  - Your accounts: a card each, with kind, currency and reminders in its heading line.
- [ ] **Step 4: Update the helpers** to wait for the "Choose files…" button, not the hidden input.
- [ ] **Step 5: Run `caffeinate -i npm run check`.** Expected: PASS.
- [ ] **Step 6: Commit** "Aubergine: Accounts and import".

### Task 13: Help

**Files:**
- Modify: `index.html` (`#help-content`), `src/ui/help.js`, `styles.css`
- Test: `tests/e2e/shell-nav.spec.js`, `tests/e2e/privacy.spec.js`

- [ ] **Step 1: Write the failing browser test** `Help has the steps and privacy`: h3 "See where your money goes in a typical month"; a numbered list of five items starting Import your statements, Confirm transfers, Categorise the biggest buckets, Read your Typical month, Back up; h3 "Your data stays here"; and the text "Nothing is uploaded or sent anywhere." and "Backups aren't encrypted".
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement** with the mockup's Help wording, as a real `ol`, and privacy beside it from 60rem. Got it is solid while it shows, with Import a statement outlined; after that Import a statement is solid.
- [ ] **Step 4: Check for leftovers.** Remove CSS rules whose class no longer appears in `src/` or `index.html`.
- [ ] **Step 5: Run `caffeinate -i npm run check`.** Expected: PASS.
- [ ] **Step 6: Commit** "Aubergine: Help". Then finish PR 5.
