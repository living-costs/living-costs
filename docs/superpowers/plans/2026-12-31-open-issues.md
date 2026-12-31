# Open Issues Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close issues #62 to #83 in six pull requests.

**Architecture:** Small fixes inside existing modules, with no new screens. New shared pieces are a direction function in `src/month-bars.js`, a statement-name check in `src/bucket-name.js` and a write queue in `src/store.js`. Only the last pull request changes stored data.

**Tech Stack:** Browser ES modules with JSDoc types, IndexedDB, `node:test`, Playwright with `@axe-core/playwright`.

**Spec:** `docs/superpowers/specs/2026-12-31-open-issues-design.md`

## Global Constraints

- Work only in this worktree. Never run `npm install` or `npm ci`. Add no dependencies.
- `src/` must pass `npm run banned`: no network code, no `innerHTML`, no dynamic imports. Render with `textContent` or `h()`.
- Thresholds live in `src/tuning.js`.
- Test data is made up. Take nothing from `fixtures/`. Never edit an existing file in `tests/fixtures/backups/`.
- Never weaken an existing assertion to make a change pass. If one contradicts the spec, stop and ask.
- WCAG 2.2 AA: keyboard use, visible focus, 320px without sideways page scrolling.
- Run browser tests as `caffeinate -diu npx playwright test <file> --workers=4`.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

- **A save fails while another waits:** the waiting save still runs, and the failure is still reported (Task 8).
- **A split leaves one part inside the Category filter:** the row stays and so does focus (Task 4).
- **An unmatched or renamed bucket after the #76 upgrade:** a name the user typed never changes (Task 12).
- **A description that is only a tab and an amount:** it keeps its key rather than becoming "(NO DESCRIPTION)" (Task 11).
- **Two errors in one dialog:** the second replaces the first, and Cancel removes it (Task 9).

## Branches and pull requests

Each branch starts at a freshly fetched `origin/main`, except the first, which is this one and carries the spec and plan.

| PR | Branch | Tasks | Closes |
|---|---|---|---|
| 1 | `worktree-open-issues` | 1 | #64, #72, #81 |
| 2 | `fix-opened-categories` | 2 to 6 | #65 to #71, #78 to #80 |
| 3 | `fix-bucket-names` | 7 | #73, #74, #75 |
| 4 | `fix-saving` | 8 to 10 | #62, #63, #77 |
| 5 | `tidy-tests` | 13 | #82, #83 |
| 6 | `foreign-amounts` | 11, 12 | #76 |

PR 6 starts only once PR 3 is merged. **To finish each PR:** run `caffeinate -diu npm run check` and expect no failures, push, then open the PR with one "Closes #N" line per issue, any known issues left alone, and the usual attribution line. Never merge it.

---

### Task 1: Say what happened to an account's columns (#64, #72, #81)

**Files:**
- Modify: `src/mapping.js`, `src/ui/import.js` (`startUpdate`, `renderMapping`, `mapAndContinue`, `toPeriod`, `fresh`, the `Flow` typedef)
- Test: `tests/unit/mapping.test.js`, `tests/e2e/update-columns.spec.js`

**Interfaces:**
- Produces: `droppedColumns(mapping: Mapping, header: string[]): string[]` in `src/mapping.js`, one sentence per saved column that `keptColumns` leaves out, in form order: Date, Description, Type, Account number, then Amount, or Debit and Credit.

- [ ] **Step 1: Write the failing unit test** `droppedColumns says which saved columns were not kept`

```js
const saved = { headerSignature: 'x', dateColumn: 'Date', dateFormat: 'DD/MM/YYYY', descriptionColumn: 'Text',
  typeColumn: 'Kind', accountIdColumn: 'Acct', amount: { single: 'Amount', signFlipped: false } };
assert.deepEqual(droppedColumns(saved, ['Date', 'Text', 'Acct', 'Acct', 'Amount']), [
  'The saved Type column, "Kind", isn\'t in this file.',
  'The saved Account number column, "Acct", appears more than once in this file.',
]);
assert.deepEqual(droppedColumns(saved, ['date', 'Text', 'Kind', 'Acct', 'Amount']), []); // as keptColumns matches
```

- [ ] **Step 2: Run** `node --test tests/unit/mapping.test.js`. Expected: FAIL, no export `droppedColumns`.
- [ ] **Step 3: Implement `droppedColumns`**, matching names with the module's `norm`, as `keptColumns` does. Run again. Expected: PASS.
- [ ] **Step 4: Write the failing browser tests**, using that file's `csv`, `toMismatch` and `toUpdate`:
  - `a saved column missing from the file is named`: the `OLD` account maps `Transaction Type`. A file without that column shows `The saved Type column, "Transaction Type", isn't in this file.` on Update columns, the Type menu shows None, and axe passes.
  - `a saved column that appears twice can't be used`: a header with `Transaction Type` twice. Check the account shows `Column appears twice: Transaction Type.` and `importAnyway(page)` has count 0. Update columns shows the "appears more than once" sentence and the Type menu shows None.
  - `an update with no readable rows says the columns weren't saved`: a new-format file whose only date is `not a date`. Choose the columns, Continue, then Skip these rows. The Accounts screen shows `No rows are left to import. The new columns weren't saved.` and `storedAccount(page).mapping` is unchanged.
- [ ] **Step 5: Run that spec file.** Expected: the three new tests FAIL. The mismatch half of the second may already pass, since it is existing behaviour.
- [ ] **Step 6: Implement in `src/ui/import.js`**
  - Add `dropped: string[]` to the flow, set in `startUpdate`. `renderMapping` shows the sentences as paragraphs in one `banner` above the fields, only while `flow.updating`.
  - Where `toPeriod` and `mapAndContinue` restart with nothing left, append ` The new columns weren't saved.` to that last message when `flow.updating`. Build the text before `restart` clears the flow.
- [ ] **Step 7: Run both test files.** Expected: PASS. Commit: `Import: say when saved or new columns aren't kept (#64, #72, #81)`. Finish PR 1.

### Task 2: One rule for an account's main direction (#71)

**Files:**
- Modify: `src/month-bars.js` (`barTotals` and the header comments), `src/progress.js` (`bucketMonths`)
- Test: `tests/unit/month-bars.test.js`, `tests/unit/progress.test.js`

**Interfaces:**
- Produces: `mainDirection(totals: number[]): -1 | 0 | 1` in `src/month-bars.js`: the sign most non-zero totals have, with a tie decided by the sign of their sum.

- [ ] **Step 1: Write the failing tests**

```js
assert.equal(mainDirection([100, 100, 100, -900]), 1);
assert.equal(mainDirection([100, -30]), 1);   // a tie: the total decides
assert.equal(mainDirection([30, -100]), -1);
assert.equal(mainDirection([0, 0, -5]), -1);  // zero months don't count
assert.equal(mainDirection([5, -5]), 0);
assert.equal(mainDirection([]), 0);
assert.deepEqual(barShares([s(100, 100, 100, -900)]), [[1, 1, 1, null]]);
```

In `progress.test.js`, `one very large refund is the month marked against`: charges of 100 in three covered months and a refund of 900 in a fourth. Only the refund's cell has `against: 'in'`.

- [ ] **Step 2: Run both files.** Expected: FAIL.
- [ ] **Step 3: Implement.** `barTotals` passes each account's non-null totals and treats 0 as 1. `bucketMonths` passes the signed sums of covered months. Run `npm test`. Expected: PASS.
- [ ] **Step 4: Commit** `Month bars: direction follows most months, not one large refund (#71)`

### Task 3: Months outside statements, and empty account labels (#69, #70, #78)

**Files:**
- Modify: `src/explore.js` (`ContentsCell`, `categoryContents`), `src/ui/month-grid.js`, `src/ui/category-explorer.js`
- Create: `tests/e2e/month-grid.spec.js`
- Test: `tests/unit/explore.test.js`, `tests/unit/category-explorer.test.js`

**Interfaces:**
- Produces: `ContentsCell` and `GridCell` gain `outside?: true`, set only for a month with transactions and no cover, with `partial: false`. `accountLabel(name: string, sums: {out: number, in: number} | undefined, money): string` is exported from `category-explorer.js`.

- [ ] **Step 1: Write the failing unit tests**
  - `a month outside every statement is marked outside`: the cell is `{ month, total, partial: false, outside: true }`. A partly covered month is still `{ month, total, partial: true }`.
  - `accountLabel('Joint', { out: 0, in: 0 }, money)` is `'Joint'`, and with `out: 500` it is `'Joint: £5.00 out'`.
- [ ] **Step 2: Write the failing browser test** `part-covered and outside months look and read differently`

Seed with `seedApp`: one bank account, one category with one bucket, a batch covering 2026-01-01 to 2026-02-15, and transactions in January, February and April. Open the category from Categories.

| Month | Visible word | Name ends | Class |
|---|---|---|---|
| February | `part` | `, part covered` | `partial` |
| April | `outside` | `, outside statements` | `partial` |
| January | none | the exact amount | neither |

March is "Not covered". Run axe in light and dark, and check that the page is no wider than 320px at that width.

- [ ] **Step 3: Run them.** Expected: FAIL, except the existing part-covered behaviour.
- [ ] **Step 4: Implement.** Outside months keep the hatched bar, by sharing the `partial` class. Update the typedef comments. Run the same tests. Expected: PASS.
- [ ] **Step 5: Commit** `Opened categories: tell months outside statements from part-covered ones (#69, #70, #78)`

### Task 4: Filters and focus in transaction lists (#66, #67, #68)

**Files:**
- Modify: `src/ui/category-view.js` (`reset`), `src/ui/transactions.js`, `src/ui/counts-as.js` (`appendSplitDialog`, `splitDialog`)
- Test: `tests/e2e/category-view.spec.js`, `tests/e2e/category-explorer.spec.js`, `tests/e2e/transactions-category.spec.js`

**Interfaces:**
- Produces: `appendSplitDialog(root, app, prefix, before?: (t: Transaction, categoryIds: string[]) => void)`, called after the dialog closes and focus is back on the row, and before the save. `drawResults` returns its `leaving(t, categoryIds)`, which moves focus only when no id matches the filter.

- [ ] **Step 1: Write the failing tests**
  - category-view, `a chosen bucket is not kept after leaving`: open Subscriptions and press a bucket. Leave by Back, then by browser back, then through the nav, pressing the bucket again each time. On each reopening no By bucket button is pressed and the Bucket menu reads All buckets.
  - category-view and category-explorer, `the Bucket menu and By bucket agree`: choosing a bucket in the menu presses its button and only that one, and focus stays on the menu. Choosing All buckets releases it.
  - transactions-category, `a split that removes the row leaves focus on a neighbour row`: filter by Uncategorised and split the first row between Gifts and Groceries. Focus lands on the Counts as of what was the second row.
  - transactions-category, `a split that keeps the row keeps its focus`: filter by Gifts and split a Gifts row between Gifts and Groceries. Focus stays on that row's Counts as.
- [ ] **Step 2: Run the three files.** Expected: FAIL, except the last test, which guards existing behaviour.
- [ ] **Step 3: Implement**
  - `reset` calls ``forgetListView(`category:${view.categoryId}`)`` before clearing, when a category is set.
  - The Bucket menu's change handler calls `app.rerender()` when `only` is given, and `update()` otherwise.
  - `leaving` takes a list of ids and is used by both Counts as and the split dialog.
- [ ] **Step 4: Run the three files and `tests/e2e/transactions.spec.js`.** Expected: PASS.
- [ ] **Step 5: Commit** `Transaction lists: filters and focus stay right (#66, #67, #68)`

### Task 5: Forced colours (#65)

**Files:**
- Modify: `styles.css`
- Create: `tests/e2e/forced-colours.spec.js`

- [ ] **Step 1: Write the failing test** `bars and the Months covered key can be told apart in forced colours`

Use `page.emulateMedia({ forcedColors: 'active' })` with `setupFixtureApp`, and compare a month on Typical month. Each `.bars .bar` has a `1px` solid border, and `.bar.month` has a different computed background from the usual bar. On Months covered, the border styles of `.swatch.cell-covered`, `.cell-partial` and `.cell-missing` are `solid`, `dashed` and `dotted`.

- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement** in one `@media (forced-colors: active)` block: a `CanvasText` border on `.bars .bar` and `.bar-key .bar`, a `CanvasText` background on `.bar.month`, and a dotted `.swatch.cell-missing`. System colours survive forced colours. Run again. Expected: PASS.
- [ ] **Step 4: Commit** `Forced colours: show Typical month's bars and tell the key's swatches apart (#65)`

### Task 6: Missing tests for opened views (#79, #80)

**Files:**
- Modify: `tests/e2e/helpers.js`, `tests/e2e/a11y.spec.js`, `tests/e2e/category-view.spec.js`, `tests/e2e/category-explorer.spec.js`, `tests/e2e/transactions-category.spec.js`, `tests/unit/typical.test.js`

**Interfaces:**
- Produces: `shortTargets(page)` and `focusRingOfFirstButton(page)` in `helpers.js`, moved from `category-view.spec.js` with the page as a parameter. `a11y.spec.js` keeps its own whole-page `shortTargets`.

- [ ] **Step 1: Move the helpers.** Run `category-view.spec.js`. Expected: PASS, unchanged.
- [ ] **Step 2: Add the tests**
  - category-explorer: Groceries has no short targets, and its ring is `{ inScreen: true, width: '3px', style: 'solid', focusVisible: true }`.
  - a11y, in the existing One-offs test: the same ring check.
  - typical unit, `one-offs counts transactions moved in by an override or a split`: a bucket in an ordinary category, with one transaction overridden to a one-off category and one split partly into it. That bucket's row in `partContents(state, tuning, 'oneoffs')` has `moved: 2`. Use the part name from the `PartName` typedef.
  - transactions-category, `focus goes to the Category filter when the last row leaves`: filter by Uncategorised, search for text that leaves one row, then move it to Gifts. `txns-category` has focus.
- [ ] **Step 3: Run the four files.** Expected: PASS. A failure here is a real bug: fix it in this task, and say so in the PR.
- [ ] **Step 4: Commit** `Tests: focus rings, target sizes and moved transactions in opened views (#79, #80)`. Finish PR 2.

### Task 7: Names and examples (#73, #74, #75)

**Files:**
- Modify: `src/bucket-name.js`, `src/tuning.js`, `src/ui/categorise.js` (`examples`)
- Test: `tests/unit/bucket-name.test.js`, `tests/unit/buckets.test.js`, `tests/unit/tuning.test.js`

**Interfaces:**
- Produces, in `src/bucket-name.js`:
  - `withoutRepeat(rawText: string, tuning: { repeatedNameColumn: number, repeatedNameMaxLength: number }): string`. The second parameter was a number, so update every caller and test. `ShowTuning` gains `repeatedNameMaxLength`.
  - `isStatementName(bucket: Named, normaliseWith = normalise): boolean`: false with `ownName`; otherwise true when `displayName` is one of `keys`, or an example normalises to it.
  - `exampleTransactions(txns: Transaction[], bucket: Bucket, tuning: ShowTuning): Transaction[]`: up to three, newest first, preferring distinct shown text and then filling with the newest others.
- `tuning.repeatedNameMaxLength` is 500.

- [ ] **Step 1: Write the failing tests**
  - A bucket with `keys: []`, `displayName: 'EXAMPLE SHOP'` and `exampleRawTexts: ['EXAMPLE SHOP']` shows as `Example Shop`. With `ownName: true` it shows `EXAMPLE SHOP`, and with `exampleRawTexts: []` it also shows `EXAMPLE SHOP`.
  - In `buckets.test.js`, splitting out a description whose key belongs to another bucket makes a bucket that `shownName` shows in ordinary case.
  - `withoutRepeat` returns a repeated name of 501 characters unchanged, and still shortens one of exactly 500.
  - `exampleTransactions`: given newest-first texts A, A with a repeated name, B and C, it returns A, B and C. Given only two distinct texts over three transactions, it returns all three.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement**, using `isStatementName` in both `shownName` and `plainName`. Text that is only the bucket's name counts as one shown text. Add the setting, with a comment, to `tuning.js` and to the lists in `tuning.test.js`. Correct the header comments that describe the old rule.
- [ ] **Step 4: Run** `npm test && npm run types`, then `repeated-descriptions`, `categorise` and `buckets` in the browser. Expected: PASS.
- [ ] **Step 5: Commit** `Buckets: distinct examples, ordinary case after a split, and a length limit (#73, #74, #75)`. Finish PR 3.

### Task 8: One write at a time (#62)

**Files:**
- Modify: `src/store.js`, `src/ui/help.js`, `src/ui/backup.js` (`save`)
- Test: `tests/e2e/backup-dot.spec.js`

**Interfaces:**
- Produces: `Store.apply(changes: Changes | ((state: State) => Changes), options?)`. A function runs when its write starts. `apply` and `replaceAll` share one queue, and a failed write rejects only its own promise.

- [ ] **Step 1: Write the failing tests.** In `page.evaluate`, import `new URL('src/store.js', document.baseURI).href`, call `openStore()` and use its store.
  - `a settings change saved with a data change keeps the marker`: without waiting, `apply` a category change, then ``apply((s) => ({ put: { settings: [{ ...s.settings, helpDismissed: true }] } }))``. After both settle, `unbackedChanges` and `helpDismissed` are true in `store.state` and in IndexedDB.
  - `a failed save doesn't stop the next one`: `apply` a category with no `id`, then a valid change. The first rejects, and the second is stored.
- [ ] **Step 2: Run the file.** Expected: FAIL.
- [ ] **Step 3: Implement.** Resolve a function, and call `markUnbacked`, inside the queued run. Help's dismissal and the last backup date pass functions. Backup compares `userChanges` with `changesInFile` inside its function.
- [ ] **Step 4: Run** `npm test && npm run types`, then `backup-dot`, `backup` and `shell-nav` in the browser. Expected: PASS.
- [ ] **Step 5: Commit** `Saving: one write at a time, so the backup marker isn't lost (#62)`

### Task 9: Errors inside dialogs (#63)

**Files:**
- Modify: `src/main.js` (`showError`)
- Test: `tests/e2e/buckets.spec.js`, `tests/e2e/transactions.spec.js`

- [ ] **Step 1: Write the failing tests.** Extend `a failed split keeps the ticks`, and add `a failed merge says so in the dialog` and `a failed transaction split says so in the dialog`. After `failSaves`, the reopened dialog contains one `role="alert"` with `Something went wrong saving your changes. Nothing was saved.`, visible in the viewport. `#notices` is empty and axe passes. In the merge test, failing a second time still leaves one alert, and Cancel removes it.
- [ ] **Step 2: Run both files.** Expected: FAIL.
- [ ] **Step 3: Implement.** `showError` puts the banner first inside `document.querySelector('dialog:modal')`, replacing an earlier one there, and scrolls it into view. With no open dialog it appends to the notices as now. Run again. Expected: PASS.
- [ ] **Step 4: Commit** `Errors: show a failed save inside the open dialog (#63)`

### Task 10: Drop unused indexes (#77)

**Files:**
- Modify: `src/db.js`
- Test: `tests/e2e/upgrade.spec.js`

- [ ] **Step 1: Write the failing test** `a version 1 database loses its unused indexes and keeps its data`. Seed the fixture app and read every store. Delete the database and recreate it at version 1 with the same rows and the `accountId`, `batchId` and `fileHash` indexes, then reload. The app opens on Typical month, every store's rows are equal, `transactions` and `batches` have no indexes, and the database version is 2. Also check that a new database has no indexes.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement.** `DB_VERSION = 2`. `onupgradeneeded` creates missing stores and deletes those three indexes where they exist. Run the file again. Expected: PASS, including `a newer IndexedDB version is refused`.
- [ ] **Step 4: Commit** `Database: remove indexes nothing reads (#77)`. Finish PR 4. Its description says that older copies of the app can't open the upgraded database.

### Task 11: Leave out an amount after a tab (#76)

**Files:**
- Create: `src/normalise-v1.js`, an exact copy of `src/normalise.js` before the change
- Modify: `src/normalise.js`
- Test: `tests/unit/normalise.test.js`

**Interfaces:**
- Produces: `normalise` with the same signature and `NORMALISER_VERSION = 2`. `src/normalise-v1.js` exports the old `normalise`.

- [ ] **Step 1: Freeze the copy**, before any edit. Give it a header comment saying it is frozen for upgrades from data version 6.
- [ ] **Step 2: Write the failing tests**

```js
const cases = [
  ['EXAMPLE SHOP\t12.50 US', 'EXAMPLE SHOP'], ['EXAMPLE SHOP\t8.00 USD', 'EXAMPLE SHOP'],
  ['EXAMPLE SHOP\t1,250.00 US', 'EXAMPLE SHOP'], ['EXAMPLE SHOP \t 12. ', 'EXAMPLE SHOP'],
  ['EXAMPLE SHOP 12.50 US', 'EXAMPLE SHOP 12.50 US'], ['EXAMPLE SHOP\tLEEDS', 'EXAMPLE SHOP LEEDS'],
  ['EXAMPLE SHOP\t12', 'EXAMPLE SHOP 12'], ['EXAMPLE SHOP\t12.50 EURO', 'EXAMPLE SHOP 12.50 EURO'],
  ['\t12.50 US', '12.50 US'],
];
```

Also update the version assertion to 2, and check that a 40,000-character run of tabs and spaces normalises in under 200ms.

- [ ] **Step 3: Run it.** Expected: FAIL.
- [ ] **Step 4: Implement**, as the first step of `normalise`. Trim the end, take the text after the last tab, and trim it. Drop it when it matches `/^\d[\d,]*\.\d{0,3}\s*[A-Z]{0,3}$/i` and the text before that tab isn't blank. Splitting at the tab, rather than matching the whole text, keeps it linear. Run again. Expected: PASS.
- [ ] **Step 5: Don't commit yet.** The pinned-output test needs Task 12's version bump if any fixture's key changed.

### Task 12: Upgrade stored data to version 7 (#76)

**Files:**
- Modify: `src/version.js`, `src/migrate.js`, `src/rematch.js`, `tests/unit/versions.test.js`, `CLAUDE.md`, both design documents named in the spec
- Create: `tests/fixtures/backups/v7.json` and `v7.expected.json`, using `make.js`
- Test: `tests/unit/rematch.test.js`, `tests/unit/migrate.test.js`, `tests/e2e/upgrade.spec.js`

**Interfaces:**
- Consumes: `isStatementName(bucket, normaliseWith)` from Task 7, and `normalise` from `src/normalise-v1.js`.
- Produces: `rematch` also updates `displayName` when `isStatementName(bucket, oldN)`. The new name is the new key most of the bucket's own transactions with that old key have. On a tie it is the first found, and with no such transactions it comes from an example, then from `newN(displayName)`.

- [ ] **Step 1: Write the failing tests**
  - rematch, `a statement name follows its key`: buckets named `EXAMPLE SHOP 12.50 US` (one transaction) and `EXAMPLE SHOP 8.00 USD` (two), with tabbed raw texts. After the rematch both are named `EXAMPLE SHOP`, only the second has the key `EXAMPLE SHOP`, and no transaction has changed bucket. `shownName` gives `Example Shop` for both.
  - rematch, `a typed name stays`: the same bucket with `ownName: true` keeps its name. So does one named `My shop` without the mark.
  - migrate, `version 6 data is rematched`: a version 6 backup with those buckets validates and restores at version 7, with the category on the second bucket kept. `assignBuckets` then puts a new `EXAMPLE SHOP<tab>3.10 US` transaction in that bucket.
  - upgrade browser test: write those rows as version 6 data and reload. Buckets shows Example Shop twice, and no key has an amount.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Set `DATA_VERSION = 7` and add a step `to: 7` whose `run` copies the document and whose `rematchFrom` is the version 1 normaliser. Update the rematch and its header comment.
- [ ] **Step 4: Update `PINNED`** from the failure message. Run `npm test`. Expected: only the missing v7 files fail.
- [ ] **Step 5: Freeze version 7.** Run `node tests/fixtures/backups/make.js` once, then `git status --short tests/fixtures/backups`. Expected: only the two v7 files are new, and none is modified. Run `npm test`. Expected: PASS.
- [ ] **Step 6: Update the documents.** Add the new step to the normaliser list in `2026-11-04-living-costs-design.md`, and note in `2026-12-31-repeated-descriptions-design.md` that this replaces its display-only limit. In `CLAUDE.md`, add "a final amount after a tab" to the first Normalisation rule.
- [ ] **Step 7: Commit** `Buckets: group purchases that differ only by a foreign amount (#76)`. Finish PR 6. Its description ends with: "After merging, tag the merge commit: `git tag data-v7 <merge-sha> && git push origin data-v7`".

### Task 13: Reminder settings and the nav comment (#82, #83)

**Files:**
- Modify: `tests/unit/versions.test.js`, `src/ui/nav.js` (header comment only)

- [ ] **Step 1: Add the test** `every frozen backup keeps its accounts' reminder settings`. For each version, map the accounts in the raw JSON and in the restored state to `[id, skippedCheck ?? null, remindersOff ?? null]`, sort both by id, and expect them to be equal. Also check that version 5 has at least one account with each setting, so the test can't pass on nothing.
- [ ] **Step 2: Prove it can fail.** Temporarily drop `remindersOff` where `src/backup.js` validates accounts. Run `node --test tests/unit/versions.test.js`. Expected: FAIL. Undo that, check with `git diff src/backup.js`, and run again. Expected: PASS.
- [ ] **Step 3: Rewrap the `nav.js` header comment** to the width of its other lines, with the wording unchanged.
- [ ] **Step 4: Commit** `Tests: reminder settings in frozen backups; rewrap a comment (#82, #83)`. Finish PR 5.
