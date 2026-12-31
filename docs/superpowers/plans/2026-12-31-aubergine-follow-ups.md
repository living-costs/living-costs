# Aubergine follow-ups Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put right the points the owner raised after the Aubergine redesign, then bring the README up to date.

**Architecture:** Display changes only. New rules (High or Low, not itemised, months by year, "same text") are small pure functions in the existing non-UI modules with unit tests. The screens in `src/ui/` and `styles.css` use them.

**Tech Stack:** Plain ES modules with JSDoc types, `node:test`, Playwright with `@axe-core/playwright`, `tsc --checkJs`.

**Spec:** `docs/superpowers/specs/2026-12-31-aubergine-follow-ups-design.md`

## Global Constraints

- `DATA_VERSION`, stored data, totals, search and sorting don't change.
- No new dependencies. Never run `npm install` or `npm ci`.
- No `innerHTML` or inline `style` attributes. Dynamic sizes are set through the CSSOM (`el.style.x = …`), as `month-grid.js` does.
- Thresholds stay in `src/tuning.js`. None are added.
- WCAG 2.2 AA in light and dark, everything by keyboard, never colour alone, no sideways page scrolling at 320px.
- All test data is made up. Never copy anything from `fixtures/`.
- Work in the worktree `.claude/worktrees/aubergine-follow-ups`, branch `aubergine-follow-ups`. Never commit to `main`.
- Browser tests: check that nothing else is listening on port 4173 first (`lsof -nP -iTCP:4173 -sTCP:LISTEN`), because Playwright reuses a running server, which could be another worktree's. Run them under `caffeinate -diu` with `--workers=4`.
- End each commit message with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

- **Ticks on a category that has left the tables** (the window changed): Untick all clears those too, so they don't come back ticked. Task 1.
- **A renamed or numbered card category**, such as "Old card (Not Itemised) 2": still in the not itemised group. Task 2.
- **A High or Low month while pressed, in dark theme:** the red label stays readable on the pressed background. Task 3.
- **Statements covering one month, or crossing New Year:** one table with eleven blank cells, or two tables, and no invented "None". Task 4.
- **A merged bucket**, where one bank text matches the name and others don't: only the matching one changes case. Task 5.

---

### Task 1: Typical month: Untick all, month order, compared bar, dropdown arrow

**Files:**
- Modify: `src/ui/typical.js` (`summaryList`, `compareControls`, `windowControls`, `bar` comment), `styles.css` (`.select-box::after`, `.bar.month`, `.ticked-which`)
- Test: `tests/e2e/typical-ticks.spec.js`, `tests/e2e/typical-compare.spec.js`, `tests/e2e/typical-parts.spec.js`

- [ ] **Step 1: Write the failing browser tests**

In `typical-ticks.spec.js`, using that file's existing setup:
- `Untick all clears every tick and moves focus to the hint`: with nothing ticked, `getByRole('button', { name: 'Untick all' })` has count 0. Tick two categories, press it by keyboard (Enter), then no checkbox in `table.typical` is checked, the button has count 0, and the text "Tick categories to add them up here." is focused.
- `Untick all works while comparing a month`: the same, with a month chosen in Compare with.
- `Untick all also clears a category the window has hidden`: tick one category that is present only in some months and one that is always present, narrow the window so the first leaves the tables, press Untick all, widen the window again, and expect the first to be unticked.

In `typical-compare.spec.js`:
- Change the "newest first" assertion: From's first option is now `Nov 2025`, and its last is `Oct 2026`. To is also ascending.
- Compare with's options are `No month`, then `Nov 2025` … `Oct 2026`.
- `.bar.month` has a computed `background-color` equal to `--accent` (`rgb(123, 45, 128)` in light) and `border-top-width` of `0px`.

- [ ] **Step 2: Run them and see them fail**

Run: `caffeinate -diu npx playwright test typical-ticks typical-compare --workers=4`
Expected: the new and changed assertions fail.

- [ ] **Step 3: Implement**

- `summaryList` gets one more parameter, `onUntick: () => void`. While anything is ticked, the `.ticked-which` paragraph is the names followed by `button.link` "Untick all" with focus key `typical-untick`. Otherwise it is the hint, with `tabindex="-1"` and focus key `typical-ticked-hint`.
- `onUntick` calls `ui.ticked.clear()`, redraws keeping the panel's scroll position (share the code in `onTick`), then `focusKey('typical-ticked-hint')`.
- Remove both `.reverse()` calls on the month lists, and update the "newest first" comment.
- `.bar.month { background: var(--accent); }`, with no border. Update the comments that call it outlined.
- `.select-box::after`: `top: calc(50% - 0.35rem - 1.5px)`.

- [ ] **Step 4: Fix tests that pick a month by position**

`grep -rn "selectOption({ index\|options run newest\|\.nth(" tests/e2e/typical*.js tests/e2e/category-view.spec.js`. Change each month pick to choose by label, so it doesn't depend on order. Keep what each test checks.

- [ ] **Step 5: Run the tests, and look at the arrow**

Run: `caffeinate -diu npx playwright test typical category-view a11y --workers=4`
Expected: PASS. Take a screenshot of a dropdown at 2× device scale before and after. The arrow should look centred on the text. Adjust within 1 to 2px if not.

- [ ] **Step 6: Commit** `Typical month: Untick all, months oldest first, solid compared bar, higher dropdown arrows`

---

### Task 2: Cards not itemised, and Categories headings

**Files:**
- Modify: `src/categories.js` (`GROUPS`, `groupOf`), `src/transfers.js` (`markPlaceholder`), `src/ui/categorise.js` (`COLUMNS`), `src/ui/categories.js` (`table`), `styles.css` (`table.categories .group > th`)
- Test: `tests/unit/categories.test.js`, `tests/e2e/transfers.spec.js`, `tests/e2e/categories.spec.js`

**Interfaces:**
- Produces, in `src/categories.js`:
  - `NOT_ITEMISED: '(not itemised)'`, also used by `markPlaceholder` to make the name
  - `NOT_ITEMISED_TITLE: 'Cards not itemised'`
  - `isNotItemised(category: {name: string, kind: CategoryKind}): boolean`

- [ ] **Step 1: Write the failing unit tests**

```js
test('isNotItemised: a spend category with the words in its name, in any case', () => {
  assert.equal(isNotItemised({ name: 'Other Card (not itemised)', kind: 'spend' }), true);
  assert.equal(isNotItemised({ name: 'Old card (Not Itemised) 2', kind: 'spend' }), true);
  assert.equal(isNotItemised({ name: 'Other Card', kind: 'spend' }), false);
  assert.equal(isNotItemised({ name: 'Other Card (not itemised)', kind: 'transfer' }), false);
});

test('categoryGroups: not itemised cards have their own group, whatever their budget type', () => {
  const groups = categoryGroups([cat('Food', 'spend', 'variable'), cat('A (not itemised)', 'spend', 'variable'),
    cat('B (not itemised)', 'spend', 'fixed')], 1);
  assert.deepEqual(groups.map((g) => [g.title, g.items.map((i) => i.category.name)]),
    [['Variable spending', ['Food']], ['Cards not itemised', ['A (not itemised)', 'B (not itemised)']]]);
});
```

- [ ] **Step 2: Run** `node --test tests/unit/categories.test.js`. Expected: FAIL, `isNotItemised` isn't exported.

- [ ] **Step 3: Implement the grouping**

Add the group with id `notitemised` straight after `oneoff` in `GROUPS`, and put it after `oneoff` in the third entry of `COLUMNS`. Number keys are untouched, because they come from position.

- [ ] **Step 4: Run** the unit tests again. Expected: PASS.

- [ ] **Step 5: Write the failing browser tests**

- `transfers.spec.js`, after the test that adds Other Card: on Categorise, the list under the heading "Cards not itemised" has a button "Other Card (not itemised)", and the one under "Variable spending" doesn't.
- `categories.spec.js`: after adding a category named "Test card (not itemised)", kind Spend, the `tr.group` headings start `Spend`, `Cards not itemised`, `Income`. The new category's row is in the second section, and its Kind still shows Spend. Renaming it to "Test card" moves it into the Spend section.
- `categories.spec.js`: a group heading's computed colour is the same as a Delete button's.

- [ ] **Step 6: Implement the Categories screen**

`table` builds its sections as: for each kind, its categories that aren't not itemised, and straight after `spend`, a section titled `NOT_ITEMISED_TITLE`. Empty sections are left out, as now. Headings: `color: var(--danger); font-size: 1rem`.

- [ ] **Step 7: Run** `npm test && caffeinate -diu npx playwright test transfers categories categorise a11y theme --workers=4`. Expected: PASS, including the existing check that Categorise fits a 1280 × 800 window.

- [ ] **Step 8: Commit** `Cards not itemised: a group of their own on Categorise and Categories, and red section headings`

---

### Task 3: High, Low and the usual month

**Files:**
- Modify: `src/typical.js` (`unusualFlags`, `MonthCell`, `monthCells`), `src/progress.js` (`bucketMonths`), `src/month-bars.js`, `src/ui/month-grid.js`, `src/ui/category-view.js`, `src/tuning.js` (comment), `styles.css`
- Test: `tests/unit/typical.test.js`, `tests/unit/progress.test.js`, `tests/unit/month-bars.test.js`, `tests/e2e/categorise.spec.js`, `tests/e2e/category-view.spec.js`

**Interfaces:**
- `unusualFlags(totals: number[], percent: number): boolean[]` becomes `unusualMarks(totals: number[], percent: number): (Unusual|null)[]`, with `Unusual = 'high'|'low'`
- `MonthCell.unusual: Unusual|null`, and `GridCell.unusual?: Unusual|null`
- `barScale(series): number` in `src/month-bars.js`: the total that fills a whole bar, at least 1. `barShares` uses it.
- Each `monthGrid` series may have `usual?: number`

- [ ] **Step 1: Write the failing unit tests**

```js
test('unusualMarks: exactly the percent is not marked', () => {
  assert.deepEqual(unusualMarks([100, 100, 0, 200, 100, 125], 25), [null, null, 'low', 'high', null, null]);
});
test('unusualMarks: nothing is marked when the median is 0', () => {
  assert.deepEqual(unusualMarks([0, 0, 5], 25), [null, null, null]);
});
test('unusualMarks: below zero, further from zero is high', () => {
  assert.deepEqual(unusualMarks([-100, -100, -300, 50], 25), [null, null, 'high', 'low']);
  assert.deepEqual(unusualMarks([], 25), []);
});
```

These replace the two `unusualFlags` tests. Also:
- `progress.test.js`: `bucketMonths` marks a refund month `'low'` even when its absolute total is far above the median. Update the existing boolean expectations to `'high'`, `'low'` or `null`.
- `typical.test.js`: update the `cells.map((c) => c.unusual)` expectations the same way. Add: for a Variable category, each account's `share` equals the median of its covered cells.
- `month-bars.test.js`: `barScale` is 100 for totals 100, 50 and -30, and 1 for all zero.

- [ ] **Step 2: Run** `npm test`. Expected: FAIL on the missing exports.

- [ ] **Step 3: Implement the rules.** In `unusualMarks`, a marked total is high when `Math.sign(m) * (t - m) > 0`. In `bucketMonths`, a cell with `against` that is marked becomes `'low'`.

- [ ] **Step 4: Run** `npm test && npm run types`. Expected: PASS.

- [ ] **Step 5: Write the failing browser tests**

- `categorise.spec.js`, the June test: the accessible name is `Jun 2026 £960.30, unusually high`. The cell shows "High". `.whole` has a computed `font-weight` of `400`. `.month-bar` has the same computed `background-color` as another month's bar. There is no `.usual-line` on Categorise.
- `category-view.spec.js`, Groceries (Variable, two accounts): June's name ends `, unusually high`, and the text removed in the `juneTotal` helpers changes to match. There are two `.usual-line` elements and the labels `Usual £309` and `Usual £429`, both `aria-hidden`. For one ordinary month, the line's height above the bars' base equals `usual ÷ that month's total × that bar's height`, within 2px.
- `category-view.spec.js`: a Fixed category (Subscriptions) and an Annual one (Council tax) have no `.usual-line`.
- `category-view.spec.js`: press June in dark theme and run axe. At 320px wide, the page has no sideways scrolling.

- [ ] **Step 6: Implement the grid**

- A marked cell shows `<span class="mark" aria-hidden="true">High</span>` (or `Low`) above the amount. The hidden name says `, unusually high` or `, unusually low`. The button keeps the class `unusual`.
- `category-view.js` sets `usual: a.share` on each series when `detail.row.budgetType === 'variable'` and the share is above 0.
- For a series with `usual`, `monthGrid` adds `.usual-line` at `usual / barScale(series) * BAR_REM` rem above the bars' base, and `.usual-label` with `Usual ${formatWhole(usual, currency)}` after the last month, inside the scroll box.
- CSS: `.mark` is `--danger` with weight 600. The line is `1px dashed var(--control)`, behind the bars and amounts. Amounts and marks have the background they sit on, so the line never crosses text, including in a pressed cell. Remove the hollow bar and the bold amount.
- `tuning.js` comment: "a month more than this % from its row's median is marked High or Low".

- [ ] **Step 7: Run** `caffeinate -diu npx playwright test categorise category a11y theme typical --workers=4`. Expected: PASS. Look at screenshots of Groceries in light and dark and compare them with the design.

- [ ] **Step 8: Commit** `Month bars: solid, with High and Low in words, and a line at the usual month`

---

### Task 4: Months covered, a table for each year

**Files:**
- Modify: `src/coverage.js`, `src/ui/accounts.js` (`CELL_TEXT`, `byMonth`), `styles.css` (`table.by-month`)
- Test: `tests/unit/coverage.test.js`, `tests/e2e/import.spec.js`, `tests/e2e/transfers.spec.js`

**Interfaces:**
- Produces: `monthsByYear(months: string[]): {year: string, months: (string|null)[]}[]` in `src/coverage.js`, newest year first. Each has twelve entries, January to December, null for a month that isn't in `months`.

- [ ] **Step 1: Write the failing unit tests**

```js
test('monthsByYear: newest year first, with blanks outside the covered months', () => {
  const years = monthsByYear(['2025-11', '2025-12', '2026-01']);
  assert.deepEqual(years.map((y) => y.year), ['2026', '2025']);
  assert.deepEqual(years[0].months, ['2026-01', ...Array(11).fill(null)]);
  assert.deepEqual(years[1].months, [...Array(10).fill(null), '2025-11', '2025-12']);
});
test('monthsByYear: one month is one table, and none is none', () => {
  assert.deepEqual(monthsByYear(['2026-08'])[0].months.filter(Boolean), ['2026-08']);
  assert.equal(monthsByYear(['2026-08']).length, 1);
  assert.deepEqual(monthsByYear([]), []);
});
```

- [ ] **Step 2: Run** `node --test tests/unit/coverage.test.js`. Expected: FAIL, not exported. Implement it, run again, and expect PASS.

- [ ] **Step 3: Write the failing browser tests**

- `import.spec.js`: `monthCell` finds the table named `Months covered, <year>`, taking the year from its month argument. Whole-month cells now read as the bare count, such as `String(sep)` in place of `` `✓ ${sep}` ``.
- New test, `Months covered has a table for each year, with equal columns`: import `bank-a-current.csv`, `bank-b-2026-08.csv` and a file declared to cover only part of October 2026. Then:
  - the tables are named `Months covered, 2026` and `Months covered, 2025`, in that order
  - in each table, the twelve month headers' widths differ by no more than 1px
  - Bank B joint, July 2026 reads `None`, and its computed colour is `--muted`
  - the part-covered cell reads as its count followed by the visually hidden text `, part of the month`, and has a dashed border
  - Bank A current, January 2025 is empty
  - at 1024px wide, the scroll box's `scrollWidth` is no more than its `clientWidth`
  - axe passes in light and dark
- `import.spec.js`, the 320px test: the page doesn't scroll sideways on Months covered. This check exists; keep it passing.
- `transfers.spec.js`: in each year's table, the unimported card's row is one cell, `Not itemised`.

- [ ] **Step 4: Implement `byMonth`**

- One scroll box, as now, holding a `table.by-month` for each year with `aria-label` `Months covered, <year>`. The first column header is the year. Each month's header is its short name plus the year, visually hidden.
- A null month is an empty `td`. The placeholder row's `colspan` is 12.
- `CELL_TEXT` returns the count for covered, the count plus the hidden text for partial, and `None` for missing.
- Under the tables, a key with `aria-hidden="true"`: "Whole month", "Part of the month", "No statement".
- CSS: `table-layout: fixed`, a fixed first column, and a minimum table width that makes only narrow windows scroll. Partial cells have a dashed border and no fill. Missing cells have a `1px solid var(--line)` border, no fill, `--muted` text and normal weight.
- Keep the intro line, "Transactions in each month your statements cover, …".

- [ ] **Step 5: Run** `npm test && npm run types && caffeinate -diu npx playwright test import transfers statement-reminder a11y --workers=4`. Expected: PASS. Look at screenshots at 1200px and 320px.

- [ ] **Step 6: Commit** `Months covered: a table for each year, with equal columns`

---

### Task 5: Repeated descriptions

**Files:**
- Modify: `src/bucket-name.js`, `src/ui/categorise.js` (`examples`, and the unusual and flagged rows), `src/ui/transactions.js` (`row`), `src/ui/typical.js` (`oneOffList`), `styles.css` if an example without text needs it
- Test: `tests/unit/bucket-name.test.js`, `tests/e2e/categorise.spec.js`, `tests/e2e/category-view.spec.js`

Transfers and the import checks keep the bank's exact text. They compare bank rows and don't show bucket names beside them.

**Interfaces:**
- Produces, in `src/bucket-name.js`:
  - `isBucketName(rawText: string, displayName: string): boolean`: equal once both are trimmed, runs of spaces are one space, and both are upper case
  - `shownText(rawText: string, bucket: Pick<Bucket, 'displayName'|'keys'>|undefined, keepCapitals: string[]): string`: `shownName` when they match, otherwise `rawText` unchanged

- [ ] **Step 1: Write the failing unit tests**

```js
const bucket = { displayName: 'EXAMPLE ENERGY', keys: ['EXAMPLE ENERGY', 'EXAMPLE ENERGY DD'] };
const text = (raw, b = bucket) => shownText(raw, b, tuning.keepCapitals);

test('text that is the bucket name is shown as the name is', () => {
  assert.equal(text('EXAMPLE ENERGY'), 'Example Energy');
  assert.equal(text(' Example  ENERGY '), 'Example Energy');
});
test('any other text stays exactly as the bank wrote it', () => {
  assert.equal(text('CARD PURCHASE EXAMPLE ENERGY'), 'CARD PURCHASE EXAMPLE ENERGY');
  assert.equal(text('EXAMPLE ENERGY DD'), 'EXAMPLE ENERGY DD'); // merged in
  assert.equal(text('EXAMPLE ENERGY', { ...bucket, displayName: 'Power' }), 'EXAMPLE ENERGY'); // renamed
  assert.equal(text('EXAMPLE ENERGY', undefined), 'EXAMPLE ENERGY');
});
```

- [ ] **Step 2: Run** `node --test tests/unit/bucket-name.test.js`. Expected: FAIL. Implement both functions, run again, and expect PASS.

- [ ] **Step 3: Write the failing browser tests**

- `categorise.spec.js`: on the card "Paypal Payment", an example has its date and `£2.99` but no `.raw` element. On a card whose bank text is longer than its name, `.raw` still shows the full text.
- `category-view.spec.js`: open Utilities, which holds the EXAMPLE ENERGY bucket. Its transactions show `Example Energy` in `.raw`, compared as an exact, case-sensitive string. In Groceries, `CARD PURCHASE TESCO STORES 2041` is unchanged.

- [ ] **Step 4: Implement.** `examples` takes the bucket and leaves out the `.raw` span when `isBucketName` is true. The other places use `shownText`, looking buckets up from a `Map` made once per render. Accessible names that use `rawText`, such as "Counts as for …", stay as they are.

- [ ] **Step 5: Run** `npm test && npm run types && caffeinate -diu npx playwright test categorise category transactions typical suggestions --workers=4`. Expected: PASS. A test that compares exact text in capitals is updated only where the design changes that text.

- [ ] **Step 6: Commit** `Descriptions the same as their bucket's name no longer look repeated`

---

### Task 6: Main design, full checks and the first pull request

**Files:**
- Modify: `docs/superpowers/specs/2026-11-04-living-costs-design.md`

- [ ] **Step 1: Update the main design** where it describes Months covered (a table for each year; no tick or "Partial"), its months as bars (High, Low, the usual line, and nothing marked when the median is £0), the Categorise groups and Categories sections (Cards not itemised), Compare and the window pickers if they mention order, the ticked total (Untick all), and `unusualMonthPercent`.
- [ ] **Step 2: Run** `caffeinate -diu npm run check`. Expected: every check passes. Report any failure as it is.
- [ ] **Step 3: Review the whole branch** against the design, and fix what's found.
- [ ] **Step 4: Commit, push and open the pull request** titled `Aubergine follow-ups: month bars, Months covered by year, cards not itemised and more`. Its description covers each change, any known issues left alone, and that `DATA_VERSION` is unchanged. Don't merge it.

---

### Task 7: README, in a second pull request

Start once the owner has merged the first: `git fetch origin`, then branch `readme-current-behaviour` from `origin/main`, in this worktree.

**Files:**
- Modify: `README.md` ("Using it" only)

- [ ] **Step 1: Replace "Using it" with this text**

```markdown
## Using it

1. **Download CSV statements** from each bank, savings and credit card account, ideally covering the last 12 months.
2. **Import them** on the **Accounts** screen. You can add several files for one account at once, and it remembers each account's column layout for next time. **Months covered** shows any gaps. A dot on the Accounts button means a new statement should be ready to import.
3. **Confirm transfers** between your own accounts on the **Transfers** screen, so they don't count as spending. If you repay a card whose statements you don't import, add it there too, and its repayments count as spending.
4. **Categorise** your spending. The app groups matching payments into buckets and shows the biggest first. It suggests categories for merchants it recognises, but only applies one when you accept it. Stop when the percentage looks good enough.
5. **Read your Typical month**: income, regular spending and what remains. You can choose which months it uses, compare one month against it, open a category to see what is behind it, and copy the figures into a spreadsheet.
6. **Save a backup** on the **Backup** screen. It holds everything, including your transactions, so restoring it in another browser needs no re-import. A dot on the Backup button means there are changes you haven't backed up.

Come back when you have new statements: import them, and the app remembers how you categorised the same payments before. The **Buckets**, **Transactions** and **Categories** screens let you search, correct and reorganise at any time.
```

- [ ] **Step 2: Check each sentence against the running app,** then the rest of the README against the code. The `npm run` commands must match `package.json`. Correct the text if the app differs.
- [ ] **Step 3: Run** `npm run banned && npm test`. Expected: PASS.
- [ ] **Step 4: Commit, push and open the pull request** titled `README: describe the app as it is now`. Don't merge it.
