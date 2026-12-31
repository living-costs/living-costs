# Update Columns Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the user replace an account's saved columns during an import, when the bank changes its CSV format.

**Architecture:** A pure function in `src/mapping.js` works out which saved columns still fit a file's header. The import flow (`src/ui/import.js`) uses it to fill in the existing column form, reached from the mismatch step by a new "Update columns" button. An `updating` flag on the flow makes the new mapping win over the stored one when the import is saved.

**Tech Stack:** Plain ES modules with JSDoc types, `node:test`, Playwright with axe. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-31-update-columns-design.md`

## Global Constraints

- One saved format per account: the new columns replace the old ones, and only when the user saves.
- Name, kind and currency aren't shown when updating, and don't change.
- The app doesn't guess which new columns replace a missing one.
- No change to stored data or backups. `DATA_VERSION` stays the same.
- Test data is made up. Nothing from `fixtures/` goes in code, tests, docs or commits.
- Build DOM with `h()`. No HTML-string APIs or network code.
- Never run `npm install` or `npm ci`. Run browser tests under `caffeinate -diu`, with at most 4 workers.
- Work only in this worktree. End commit messages with the session's `Co-Authored-By` line.

## Review Focus

- Data changes elsewhere while an update is at Summary: the re-planned import must still save the new columns (Task 2, test 4).
- A new-format file whose rows are all already imported: the user must still be able to save the new columns (Task 2, test 3).
- The user clicks Update columns for the wrong account, then cancels: that account keeps its old columns (Task 2, test 2).
- The bank changes only the capitals or spacing of a header: the filled-in column must use the file's spelling, or the dropdown shows nothing (Task 1).
- The new file has a saved column name twice: it must be left for the user to choose, not picked silently (Task 1).

---

### Task 1: Which saved columns still fit

**Files:**
- Modify: `src/mapping.js`
- Test: `tests/unit/mapping.test.js`

**Interfaces:**
- Consumes: `Mapping` from `src/types.js`, and the file's private `norm`.
- Produces, in `src/mapping.js`:
  - `ColumnChoices`: `{amountStyle:'single'|'split', signFlipped:boolean, dateColumn:string, descriptionColumn:string, typeColumn:string, accountIdColumn:string, amountColumn:string, debitColumn:string, creditColumn:string}`. `''` means not chosen.
  - `keptColumns(mapping: Mapping, header: string[]): ColumnChoices`

- [ ] **Step 1: Write the failing tests**

```js
const NEW_HEADER = ['Transaction Date', 'Transaction Type', 'Transaction Description', 'Debit Amount', 'Credit Amount', 'Balance'];
/** @type {Mapping} */
const signed = {
  headerSignature: 'transaction date,transaction type,transaction description,amount,balance',
  dateColumn: 'Transaction Date', dateFormat: 'DD/MM/YYYY', descriptionColumn: 'Transaction Description',
  typeColumn: 'Transaction Type', amount: { single: 'Amount', signFlipped: true },
};

test('keptColumns keeps what is still in the file and leaves the rest to choose', () => {
  assert.deepEqual(keptColumns(signed, NEW_HEADER), {
    amountStyle: 'single', signFlipped: true,
    dateColumn: 'Transaction Date', descriptionColumn: 'Transaction Description',
    typeColumn: 'Transaction Type', accountIdColumn: '',
    amountColumn: '', debitColumn: '', creditColumn: '',
  });
});

test('keptColumns keeps debit and credit columns, and drops a missing account number column', () => {
  const kept = keptColumns(dc, ['Date', 'Details', 'Type', 'Debit', 'Credit']);
  assert.equal(kept.amountStyle, 'split');
  assert.equal(kept.signFlipped, false);
  assert.equal(kept.debitColumn, 'Debit');
  assert.equal(kept.creditColumn, 'Credit');
  assert.equal(kept.amountColumn, '');
  assert.equal(kept.accountIdColumn, '');
});

test("keptColumns uses the file's spelling, and leaves out a column that appears twice", () => {
  const kept = keptColumns(dc, [' DATE', 'details', 'Type', 'Type', 'Debit', 'Credit', 'Account']);
  assert.equal(kept.dateColumn, ' DATE');
  assert.equal(kept.descriptionColumn, 'details');
  assert.equal(kept.typeColumn, '');
});
```

- [ ] **Step 2: Run** `node --test tests/unit/mapping.test.js`. Expected: FAIL, no export named `keptColumns`.
- [ ] **Step 3: Implement `keptColumns`.** Match names with `norm`, and return the header's own text when exactly one column matches, otherwise `''`.
- [ ] **Step 4: Run** `node --test tests/unit/mapping.test.js && npm run types`. Expected: PASS, no type errors.
- [ ] **Step 5: Commit** `Mapping: work out which saved columns still fit a file`.

---

### Task 2: Update columns in the import flow

**Files:**
- Modify: `src/ui/import.js` (`Flow`, `fresh`, `onAccountContinue`, `renderMismatch`, `renderMapping`, `renderSummary`, `currentAccount`, `onImport`)
- Modify: `CLAUDE.md`, `README.md`, `docs/superpowers/specs/2026-11-04-living-costs-design.md`
- Create: `tests/e2e/update-columns.spec.js`
- Modify: `tests/e2e/import.spec.js` (the test `warns when the columns do not match the chosen account`)

**Interfaces:**
- Consumes: `keptColumns(mapping, header): ColumnChoices` and `mappingProblems(mapping, header): string[]` from `src/mapping.js`.
- Produces: `updating: boolean` on `Flow`, false in `fresh()`.

- [ ] **Step 1: Write the failing browser tests**

In `tests/e2e/update-columns.spec.js`, with the same `beforeEach` and `afterEach` CSP checks as `import.spec.js`. Write each CSV to `testInfo.outputPath()`.

```js
const OLD = `Transaction Date,Transaction Type,Transaction Description,Amount,Balance
27/08/2026,null,TRANSFER FROM SAMPLE,+200.00,1200.00
31/08/2026,null,INTEREST,+1.23,1201.23
05/09/2026,DEB,SAMPLE PLUMBING,-45.50,1155.73
`;
const NEW_HEADER = 'Transaction Date,Transaction Type,Transaction Description,Debit Amount,Credit Amount,Balance';
const OVERLAP = `31/08/2026,,INTEREST,,1.23,1201.23
05/09/2026,DEB,SAMPLE PLUMBING,45.50,,1155.73
`;
const NEW = `${NEW_HEADER}
${OVERLAP}30/09/2026,,INTEREST,,1.25,1156.98
02/10/2026,DEB,SAMPLE GARAGE,80.00,,1076.98
`;
const SAVINGS = { new: { name: 'Savings', kind: 'bank' }, mapping: 'savings' };
```

A local helper `toUpdate(page, file)` picks the file, chooses the existing account Savings and clicks Update columns. `chooseSplit(page)` checks "Separate debit and credit columns", then chooses `Debit Amount` and `Credit Amount`. Each test starts by importing `OLD` into a new account with `SAVINGS`.

1. `a new format updates the columns and keeps the account's history`
   - The mismatch step shows "These columns don't match Savings's saved setup." and "Missing column: Amount.", and has no "Import anyway" button.
   - After Update columns, the heading "Update columns" has focus. There is no "Account name", "Kind" or "Currency" field. Date, Description and Type columns have the values `Transaction Date`, `Transaction Description` and `Transaction Type`. "Amount column" is `''`.
   - Continue shows "Choose the amount column." in the error summary, which has focus.
   - After `chooseSplit`, the Preview table contains `-£45.50` and `£1.23` (use the text `formatMoney` gives).
   - Summary shows "Total: 2 new, 2 already imported, 0 to review". Click Import.
   - `readStore(page, 'accounts')` has one account, with the same `id`, `name`, `kind` and `currency` as before, and `mapping.amount` equal to `{ debit: 'Debit Amount', credit: 'Credit Amount' }`.
   - `readStore(page, 'transactions')` has 5 rows. The three old ones are unchanged (same `id` and `bucketId`), and the new ones have `amountMinor` 125 and -8000.
   - Picking another file with `NEW_HEADER` offers "Savings (matches these columns)", and Continue goes straight to "Covered period".
2. `cancelling an update keeps the old columns`: update as far as Summary, then Cancel. The stored account deep-equals the one read before the update. Then pick `NEW` again, choose Savings and check that "Check the account" is shown.
3. `new columns can be saved when every row is already imported`: use `NEW_HEADER` and `OVERLAP` only. Summary shows "Nothing new to import.", with a "Save columns" button, a Cancel button and no "Done". Save columns shows "Updated the columns for Savings.", stores the new mapping and adds no batch.
4. `the new columns are saved when the data changed during the update`: at Summary, dismiss Help as in `re-plans when data changed after the summary` in `import.spec.js`, return and click Import. The "Your data changed" message shows. Click Import again. The stored mapping is the new one, and there are 5 transactions.
5. `Import anyway stays when the bank only added a column`: use the `OLD` header with `,Notes` added, and one new row. Both "Update columns" and "Import anyway" are shown, with no "Missing column" text. Import anyway reaches "Covered period". After importing, the stored mapping is unchanged.
6. `Update columns works by keyboard and is accessible`: reach and press Update columns with Tab and Enter. On the mismatch step and on the form, run `expectNoAxeViolations` in light and dark (`page.emulateMedia({ colorScheme })`), and check at 320px wide that `document.documentElement.scrollWidth` is at most 320.

- [ ] **Step 2: Rewrite the end of the existing mismatch test**

The spec changes this behaviour: `card.csv` lacks Bank B's columns, so "Import anyway" is no longer offered. Keep the warning, axe and "Choose again" assertions. Replace the "Import anyway" click and refusal assertions with: the text "Missing column: Date" is visible, "Import anyway" has count 0, and Cancel returns to "Choose files" with no `card.csv` batch. `mapFiles` still refuses files with missing columns. If no unit test in `tests/unit/import.test.js` covers that, add one there, expecting the reason to include `Missing column: Date`.

- [ ] **Step 3: Run** `caffeinate -diu npx playwright test tests/e2e/update-columns.spec.js tests/e2e/import.spec.js --workers=4`. Expected: the new tests and the rewritten test FAIL because there is no Update columns button. The others PASS.

- [ ] **Step 4: Implement**

- `onAccountContinue`: set `flow.updating = false` first, so choosing again starts clean.
- `renderMismatch`: list `mappingProblems(account.mapping, header)`, each ending with a full stop. Copy: "If the bank has changed its file format, update the columns. If the files are for another account, choose again." Buttons in order: Update columns (primary), Import anyway (secondary, only when there are no problems), Choose again (secondary), Cancel.
- Update columns sets `flow.updating = true`, clears `formErrors`, sets `flow.form` to the account's name, kind and currency plus `keptColumns(...)`, and goes to `mapping`.
- `renderMapping` when updating: the heading is "Update columns", and the name, kind and currency fields are left out. Help text: "Choose the columns to use from {file name}. They replace the ones saved for {account name} when you import."
- `currentAccount`: when `flow.updating`, return `{ ...stored, mapping: flowAccount.mapping }`. Without this, the stored mapping wins and the new columns are silently lost. Update its doc comment.
- `renderSummary`: when nothing is new and `flow.updating`, show "Save columns" (calls `onImport`, with `data-saves` and the `import-continue` focus key) and Cancel, in place of Done. `commitImport` already returns just the changed account in this case.
- `onImport`: when no batch was saved, the message is "Updated the columns for {account name}."

- [ ] **Step 5: Run** the Step 3 command again. Expected: all PASS.

- [ ] **Step 6: Update the documents**

- `CLAUDE.md`, In scope, after "CSV import with a saved column mapping per account or bank": `- Update an account's saved columns during an import, when the bank changes its file format`
- Main design doc, "Wrong account" line: add that the step names any missing columns and offers Update columns, that Import anyway is only offered when every saved column is present once, and a link to this feature's spec.
- `README.md`, step 2, after the sentence about remembering each account's column layout: "If a bank changes its layout, choose the same account and then **Update columns**."

- [ ] **Step 7: Run every check** with `npm run banned && npm test && npm run types`, then `caffeinate -diu npx playwright test --workers=4`. (`npm run check -- --workers=4` would drop the worker limit.) Expected: banned, unit, types and browser tests all PASS. Report any failure as it is.

- [ ] **Step 8: Commit** `Import: update an account's columns when its bank changes format`.

After both tasks, push the branch and open a pull request. List as known issues that an old-format file needs its columns updated again, and that the bank's new descriptions haven't been checked against its old ones.
