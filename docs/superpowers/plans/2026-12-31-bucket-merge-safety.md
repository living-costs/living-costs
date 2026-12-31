# Bucket Merge Safety Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make merging buckets deliberate, and let any bucket be split or renamed.

**Architecture:** Three pure functions in `src/buckets.js` (`bucketDescriptions`, `splitBucket`, `renameBucket`) return `Changes`, like the rest of that file. The merge dialog moves out of `src/ui/buckets.js` into its own module, used by Buckets and by the Categorise card. Split and Rename are controls on an opened bucket.

**Tech Stack:** Plain ES modules with JSDoc types, `node:test`, Playwright with axe. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-31-bucket-merge-safety-design.md`

## Global Constraints

- `DATA_VERSION` and `src/normalise.js` don't change. No new stored fields. (Changed after Task 5, with the owner's approval: buckets gained `ownName` and `DATA_VERSION` is 6, so Rename no longer refuses the bank's own text. See the spec.)
- Merge warning, exactly: "These 2 buckets will become one. You can't undo this. You can split the bucket later, but you may need to recategorise." The number follows the selection.
- Never say "Stopped" or "split a text" in the merge or split wording. It is always "split the bucket".
- Merge, Split and Save buttons carry `data-saves` and save through `whileSaving`, building `Changes` from the current `app.store.state`.
- Build DOM with `h()`. No HTML-string APIs, network code or links.
- Test data is made up. Nothing from `fixtures/` goes in code, tests, docs or commits.
- Never run `npm install` or `npm ci`. Run browser tests under `caffeinate -diu`, with at most 4 workers.
- Never weaken an existing test. Change an expected string or step only where the spec changes the behaviour.
- Work only in this worktree. End commit messages with the session's `Co-Authored-By` line.

## Review Focus

- Number keys pressed while the merge dialog is open over the Categorise card must not categorise the bucket behind it (Task 2).
- Renaming to the bank's own text in capitals ("LIDL" for a bucket shown as "Lidl") would save but look unchanged, so it must say why (Tasks 1 and 3).
- A failed save must bring the dialog or form back with the user's choices, not lose them (Tasks 2, 3 and 4).
- Two descriptions that are shown the same must be told apart in the split dialog (Task 4).
- After a split with a search or filter on, the new bucket must still be visible and focused (Task 4).

---

### Task 1: Split and rename, without screens

**Files:**
- Modify: `src/buckets.js`
- Test: `tests/unit/buckets.test.js`, `tests/unit/rules.test.js`, `tests/unit/backup.test.js`

**Interfaces:**
- Consumes: `normalise(rawText, rawType)`, `byDate` and `addExample` from `src/rules.js`, `shownName(bucket, tuning)` from `src/bucket-name.js`.
- Produces, in `src/buckets.js`:
  - `Description`: `{key: string, count: number, exampleRawTexts: string[]}`
  - `bucketDescriptions(state: State, bucketId: string): Description[]`, most transactions first, then by key with `cmp`
  - `splitBucket(state: State, bucketId: string, keys: string[]): {changes: Changes, newBucketId: string}`
  - `renameBucket(state: State, bucketId: string, name: string, tuning: ShowTuning): Changes | {error: string} | null`

- [ ] **Step 1: Write the failing tests for `bucketDescriptions` and `splitBucket`**

In `tests/unit/buckets.test.js`:

```js
/** 'BAKERY LEEDS' (2 transactions) and 'CORNER BAKERY' (3), merged under the second one's name. */
function mergedState() {
  const s = emptyState();
  applyToState(s, assignBuckets(s, [
    txn('2026-09-01', -100, 'CORNER BAKERY'), txn('2026-09-02', -200, 'CORNER BAKERY'), txn('2026-09-03', -300, 'CORNER BAKERY'),
    txn('2026-09-04', -400, 'BAKERY LEEDS'), txn('2026-09-05', -500, 'BAKERY LEEDS'),
  ]));
  const [corner, leeds] = s.buckets;
  applyToState(s, mergeBuckets(s, corner.id, [leeds.id], { displayName: 'BAKERY LEEDS', categoryId: 'c1' }));
  return s;
}

test('descriptions are listed by transactions, including one with none left', () => {
  const s = mergedState();
  s.buckets[0].keys.push('OLD BAKERY');
  assert.deepEqual(bucketDescriptions(s, s.buckets[0].id).map((d) => [d.key, d.count]),
    [['CORNER BAKERY', 3], ['BAKERY LEEDS', 2], ['OLD BAKERY', 0]]);
});

test('a split moves keys, transactions and examples, and keeps the category', () => {
  const s = mergedState();
  const before = structuredClone(s);
  const { changes, newBucketId } = splitBucket(s, s.buckets[0].id, ['BAKERY LEEDS']);
  assert.deepEqual(s, before, 'no mutation');
  applyToState(s, changes);
  const made = s.buckets.find((b) => b.id === newBucketId);
  const kept = s.buckets.find((b) => b.id !== newBucketId);
  assert.deepEqual(made, { id: newBucketId, keys: ['BAKERY LEEDS'], displayName: 'BAKERY LEEDS', categoryId: 'c1', exampleRawTexts: ['BAKERY LEEDS'] });
  // Its name moved away, so it takes the name of its largest remaining description.
  assert.deepEqual([kept.keys, kept.displayName, kept.categoryId, kept.exampleRawTexts],
    [['CORNER BAKERY'], 'CORNER BAKERY', 'c1', ['CORNER BAKERY']]);
  assert.equal(s.transactions.filter((t) => t.bucketId === newBucketId).length, 2);
  assert.equal(s.transactions.length, 5);
  const c = assignBuckets(s, [txn('2026-10-01', -1, 'BAKERY LEEDS')]);
  assert.equal(c.put.transactions[0].bucketId, newBucketId, 'imports follow');
});
```

Add these, in the same style:
- `'a typed name stays on the original after a split'`: with `displayName: 'My bakeries'`, the kept bucket still has it.
- `'several descriptions move to one new bucket, named after the largest'`: with three keys of 1, 2 and 3 transactions, moving the first two gives one new bucket with both keys, named after the one with 2.
- `'a description with no transactions can be split out'`: the new bucket has its key and `exampleRawTexts: []`.
- `'both sides of a split keep stoppedAfter'`, and `'an uncategorised split has no categoryId'` (check with `in`).
- `'a description whose key belongs to another bucket moves without the key'`: put a transaction with text `GREENGROCER` in the merged bucket while a second bucket owns that key. After the split the new bucket has `keys: []` and the transaction, and the owner's keys are unchanged.
- `'a split refuses none, all or an unknown description'`: `assert.throws` for `[]`, for every key, and for `['NOPE']`.
- `'a repayment link stays with the original bucket'`: `changes.put.accounts` is undefined.

In `tests/unit/rules.test.js`, using its `setup()`: `'splitting out a merged amount rule takes the rule with it'`. Merge the rule's bucket into an unrelated bucket `GREENGROCER`, then split out `PAYPAL PAYMENT`. Assert that `rules[0].bucketId` is `newBucketId`, the new bucket's `keys` are `[]`, the source bucket still owns `PAYPAL PAYMENT`, and a later matching import goes to `newBucketId`.

- [ ] **Step 2: Write the failing tests for `renameBucket`, backup and totals**

```js
test('rename trims, refuses a blank name, and stores nothing when unchanged', () => {
  const s = mergedState();
  const id = s.buckets[0].id;
  const tuning = { keepCapitals: [], repeatedNameColumn: 22 };
  assert.equal(renameBucket(s, id, '  My bakeries ', tuning).put.buckets[0].displayName, 'My bakeries');
  assert.deepEqual(renameBucket(s, id, '   ', tuning), { error: 'Enter a bucket name.' });
  assert.equal(renameBucket(s, id, 'Bakery Leeds', tuning), null);
  assert.deepEqual(renameBucket(s, id, 'BAKERY LEEDS', tuning),
    { error: "That is the bank's own text, so it would still show as Bakery Leeds. Try a different name." });
});
```

Also assert that a rename keeps `keys`, `categoryId`, `stoppedAfter` and `exampleRawTexts`, and that an import of `BAKERY LEEDS` afterwards still lands in the bucket.

In `tests/unit/backup.test.js`: `'a split and a rename survive backup and restore'`. Take `fixtureState()`, merge two buckets, split them, rename one, then check with the file's existing round-trip helpers that the backup validates and the buckets deep-equal.

In `tests/unit/buckets.test.js`: `'splitting a merged bucket changes no total'`. Take `fixtureState()`, merge two buckets that share a category, compute `typicalMonth(state, tuning)` from `src/typical.js`, split, compute again, and compare the two with `deepEqual`. Use a Variable category: Fixed ones are worked out per bucket, so theirs can change (see the spec).

- [ ] **Step 3: Run them and see them fail**

Run: `npm test`. Expected: import errors for the three new names.

- [ ] **Step 4: Implement the three functions in `src/buckets.js`**

- A transaction's description is `normalise(t.rawText, t.rawType)`.
- `bucketDescriptions` joins the bucket's `keys`, the `pattern` of rules whose `bucketId` is this bucket, and the descriptions of its transactions. `exampleRawTexts` is built with `byDate` and `addExample`, so at most 5.
- `splitBucket` throws on an unknown bucket, or if `keys` is empty, covers every description, or holds one that isn't there. Moved rules are those with this `bucketId` and a ticked `pattern`. Rebuild both buckets' examples from their transactions. `put` holds `buckets` always, and `transactions` and `rules` only when some move.
- `renameBucket`, in order: blank gives the error; a name equal to the current `shownName` gives `null`; a name that `shownName({ ...bucket, displayName: name }, tuning)` would change gives the second error, naming what it would show as; otherwise the change.

- [ ] **Step 5: Run the checks**

Run: `npm test && npm run types && npm run banned`. Expected: all pass.

- [ ] **Step 6: Commit**

`git commit -m "Buckets: split a bucket by description, and rename one"`

---

### Task 2: One merge dialog, with the warning, on both screens

**Files:**
- Create: `src/ui/merge-dialog.js`
- Modify: `src/ui/buckets.js` (remove `MergeDraft`, `appendMergeDialog`, `mergeDialog`), `src/ui/categorise.js` (`ui`, `resetUi`, `render`, `related`)
- Test: `tests/e2e/helpers.js`, `tests/e2e/buckets.spec.js`, `tests/e2e/categorise.spec.js`

**Interfaces:**
- Consumes: `mergeBuckets` from `src/buckets.js`.
- Produces, in `src/ui/merge-dialog.js`:
  - `MergeDraft`: `{nameFrom: string, categoryId: string}`. `nameFrom` is the id of the bucket whose name is kept.
  - `appendMergeDialog(root: HTMLElement, app: App, opts: MergeOptions): void`
  - `MergeOptions`: `{draft: MergeDraft, buckets: Bucket[], survivorId?: string, onCancel(): void, onSaving(survivorId: string): void, onFailed(): void}`. `survivorId` defaults to `draft.nameFrom`. `onSaving` clears the caller's state before the save; `onFailed` puts it back and redraws.
- Produces, in `tests/e2e/helpers.js`: `failSaves(page: Page): Promise<void>`. No failed-save helper exists yet. In the page, it replaces `IDBDatabase.prototype.transaction` with one that throws for mode `'readwrite'` and otherwise calls the original. A reload removes it.

- [ ] **Step 1: Change and add the browser tests**

In `buckets.spec.js`, `'merge'`: after the dialog opens, add

```js
await expect(dialog).toHaveAccessibleDescription("These 2 buckets will become one. You can't undo this. You can split the bucket later, but you may need to recategorise.");
await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
```

Also check that Enter at that point closes the dialog, focuses "Merge…" and leaves the stored buckets unchanged.

In `categorise.spec.js`, change `'merge from related'` to press "Merge into this…", check that the dialog is open and the stored buckets are unchanged, then press Merge. Its later assertions stay. Add:
- `'cancelling a merge from the card changes nothing'`: once with Cancel and once with Escape. Each time the stored buckets are unchanged and "Merge into this…" has focus. Run axe with the dialog open.
- `'number keys do nothing behind the merge dialog'`: with the dialog open press `1`. The card's bucket has no `categoryId` in the store and the dialog is still open.
- `'the card stays when the other name is kept'`: keep "Tesco Store". The heading becomes that name, and the stored bucket has the id the card's bucket had before.
- `'a failed merge shows the dialog again with the same choices'`: choose the other name, turn on `failSaves`, press Merge, and check that the dialog is open with that radio still chosen and the stored buckets are unchanged.

- [ ] **Step 2: Run them and see them fail**

Run: `caffeinate -diu npx playwright test tests/e2e/buckets.spec.js tests/e2e/categorise.spec.js --workers=4`. Expected: the new and changed tests fail.

- [ ] **Step 3: Move the dialog to `src/ui/merge-dialog.js`**

Keep its fields, ids and save order. Change the `#merge-about` text to the warning, and give Cancel the `autofocus` attribute, which `showModal` honours. Drop the `focusKey('merge-name-…')` call in `startMerge`. When saving, `displayName` comes from the `nameFrom` bucket and `mergeBuckets` gets `survivorId`.

- [ ] **Step 4: Use it on both screens**

- Buckets: behaviour is unchanged apart from the wording and focus.
- Categorise: add `merge: {otherId: string, draft: MergeDraft} | null` to `ui`, cleared by `resetUi` and when the other bucket has gone. The button reads "Merge into this…", uses `onePress`, and no longer has `data-saves`. Defaults: `nameFrom` is the card's bucket, and `categoryId` is the card's or else the other's or else `''`. Pass the card's bucket id as `survivorId`.
- Append the dialog to the screen root, not inside `#card`, whose keydown handler would otherwise get its keys.
- After a merge from the card, focus goes to the card (`focusKey('card')`), as now.

- [ ] **Step 5: Run the tests**

Run the Step 2 command, then `npm run types && npm run banned`. Expected: all pass.

- [ ] **Step 6: Commit**

`git commit -m "Merge: always confirm, and say it can't be undone"`

---

### Task 3: Rename an opened bucket

**Files:**
- Modify: `src/ui/buckets.js` (`ui`, `reset`, `drillIn`), `styles.css` if the form needs spacing
- Test: `tests/e2e/buckets.spec.js`

**Interfaces:**
- Consumes: `renameBucket(state, bucketId, name, tuning)` from Task 1.
- Produces: `ui.rename: {value: string, error: string} | null`. Focus keys `bucket-rename` and `bucket-rename-input`. The `.view-heading` holds the h3, Rename, then Back to buckets.

- [ ] **Step 1: Write the failing tests**

- `'rename a bucket'`: open Market Stall and press Rename. The box named "New name for Market Stall" has focus and holds "Market Stall". Type "Saturday market" and press Enter. The h3 reads "Saturday market" and Rename has focus. Back to buckets shows the row by its new name. Searching "market stall" still finds it. The stored `keys` still hold `MARKET STALL`.
- `'rename errors and cancel'`: a blank name shows "Enter a bucket name." with `aria-invalid` and focus in the box. "MARKET STALL" shows "That is the bank's own text, so it would still show as Market Stall. Try a different name." Run axe with the error showing. Escape closes the form, focuses Rename and stores nothing.
- `'saving an unchanged name stores nothing'`: press Enter at once. The form closes and the stored bucket is deep-equal to before.
- `'imports follow a renamed bucket'`: rename Amazon.co.uk, import another statement holding that merchant with `importFiles` (see its use in `categorise.spec.js`), and check there is still one bucket with that key.
- `'a failed rename keeps what was typed'`, using `failSaves` from Task 2.

- [ ] **Step 2: Run them and see them fail**

Run: `caffeinate -diu npx playwright test tests/e2e/buckets.spec.js --workers=4`. Expected: no Rename button.

- [ ] **Step 3: Implement**

Follow `renameForm` in `src/ui/categories.js`, but save through `whileSaving`. The h3 always stays. While renaming, the Rename button is hidden and the form shows below the heading row. Clear `ui.rename` in `reset()`, on Back, and when another bucket opens. A `null` result closes the form without calling `store.apply`, so the Backup dot stays off.

- [ ] **Step 4: Run the tests**

Run the Step 2 command, then `npm run types && npm run banned`. Expected: all pass, including `'drill in'`, whose Back button must still sit beside the heading.

- [ ] **Step 5: Commit**

`git commit -m "Buckets: rename an opened bucket"`

---

### Task 4: Split an opened bucket

**Files:**
- Create: `src/ui/split-bucket-dialog.js`
- Modify: `src/ui/buckets.js` (`ui`, `reset`, `drillIn`)
- Test: `tests/e2e/buckets.spec.js`

**Interfaces:**
- Consumes: `bucketDescriptions` and `splitBucket` from Task 1.
- Produces: `appendSplitBucketDialog(root: HTMLElement, app: App, opts: {draft: SplitDraft, bucket: Bucket, onCancel(): void, onSaving(): void, onSaved(newBucketId: string): void, onFailed(): void}): void`, with `SplitDraft`: `{keys: Set<string>, error: string}`. Buckets holds it as `ui.split`. The opener's focus key is `bucket-split`.

- [ ] **Step 1: Write the failing tests**

Seed the merged bucket by applying `mergeBuckets` to `importedState(['bankA', 'card'])` before `seedApp`, joining Market Stall and Farm Shop in Groceries under Market Stall's name.

- `'split a merged bucket'`: open it and press "Split bucket…". The dialog "Split bucket" lists two checkboxes, unticked, each named with its shown name and count, such as "Farm Shop 3 transactions" (take the counts from the store). It says "Both buckets stay in Groceries. Change either on the Buckets screen." Run axe. Tick Farm Shop and press Split. The list shows, Farm Shop's name button has focus, both rows are in Groceries, and their totals add up to the merged total. Then set Farm Shop to another category.
- `'a split needs one ticked and one left'`: with none ticked, and then with both, Split shows "Choose at least one, and leave at least one." The error is linked to the group with `aria-describedby`, and focus is on the first checkbox. Run axe. The stored buckets are unchanged.
- `'Split bucket shows only when there is something to split'`: absent on Amazon.co.uk, present on the merged bucket.
- `'cancelling a split changes nothing'`: Cancel and Escape each return focus to "Split bucket…".
- `'a split clears a filter that would hide the new bucket'`: search "market stall", which finds the merged bucket, then open it and split out Farm Shop. The search box is empty and Farm Shop has focus. In a second case, search "a", which matches both, and check that the search stays.
- `'descriptions shown the same are told apart'`: seed a bucket with keys `EXAMPLE BAKERY` and `EXAMPLE BAKERY EXAMPLE BAKERY`, the second from the text `'EXAMPLE BAKERY'.padEnd(22) + 'EXAMPLE BAKERY'`. The two checkboxes have different names.
- `'an uncategorised bucket has no category line'`.
- `'a split leaves no history entry behind'`: after a split, `history.state?.livingCostsSubview` is not `true` (poll, since `history.back()` is asynchronous).
- `'a failed split keeps the ticks'`, using `failSaves` from Task 2.

- [ ] **Step 2: Run them and see them fail**

Run: `caffeinate -diu npx playwright test tests/e2e/buckets.spec.js --workers=4`. Expected: no "Split bucket…" button.

- [ ] **Step 3: Implement the dialog**

Build it like `merge-dialog.js`: `showModalWhenConnected`, `onClose` for Escape and Cancel, and `whileSaving`. Text, in order: "Split bucket"; "Choose what to move to a new bucket."; the checkboxes in a `fieldset` whose legend is "Descriptions in this bucket"; the category line; Split and Cancel. A label is `shownName({ displayName: key, keys: [key], exampleRawTexts }, app.tuning)`, or the plain `key` when two labels in the list would be the same.

- [ ] **Step 4: Wire it into `drillIn`**

"Split bucket…" goes after Rename and shows when `bucketDescriptions` returns more than one. `onSaving` clears `ui.split` and `ui.drillId`, so the redraw shows the list and `subview.js` drops its history entry. `onSaved` clears `query`, `show` and `category` and redraws only if the new row isn't in the page, then focuses its `nameKey`. `onFailed` restores both and redraws.

- [ ] **Step 5: Run the tests**

Run the Step 2 command, then `npm run types && npm run banned`. Expected: all pass.

- [ ] **Step 6: Commit**

`git commit -m "Buckets: split an opened bucket"`

---

### Task 5: Small screens, documents, full check and pull request

**Files:**
- Modify: `tests/e2e/a11y.spec.js`, `CLAUDE.md`, `docs/superpowers/specs/2026-11-04-living-costs-design.md`, `README.md` if it describes merging

- [ ] **Step 1: Extend the accessibility tests**

In `a11y.spec.js`, reuse the checks that its "One-offs opened from Typical month" test uses (axe, target size, 320px width) for: an opened merged bucket, its rename form with an error, the split dialog with an error, and the merge dialog opened from the Categorise card. Run it with `caffeinate -diu npx playwright test tests/e2e/a11y.spec.js --workers=4`, and fix the styles, not the tests, if any fail.

- [ ] **Step 2: Update the documents**

- `CLAUDE.md`, In scope: "Manual bucket merging" becomes "Manual bucket merging, splitting and renaming".
- Main design, Looks related: each has "Merge into this…", which opens the merge dialog. All buckets: the dialog says a merge can't be undone; add **Splitting** and **Renaming** bullets that summarise sections 2 and 3 of the spec.

- [ ] **Step 3: Run every check**

Run: `caffeinate -diu npm run check -- --workers=4`. Expected: banned, unit, types and browser tests all pass. Report any failure as it is.

- [ ] **Step 4: Commit, push and open a pull request**

Run `git fetch origin` first, and rebase and rerun the checks if `origin/main` has moved. The description lists the spec's two split limits, the rename limit from Review Focus, and any issue left alone. The owner merges it.
