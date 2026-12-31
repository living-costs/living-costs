# Repeated Descriptions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show a merchant's name once when the bank's text repeats it.

**Architecture:** One pure function, `withoutRepeat`, in `src/bucket-name.js`. `shownName` and `shownText` use it, and every screen goes through those two. Display only: nothing stored changes.

**Tech Stack:** Plain ES modules with JSDoc types, `node:test`, Playwright with axe. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-31-repeated-descriptions-design.md`

## Global Constraints

- Display only. Stored text and names, search, sorting, bucket matching, suggestions and backups don't change. `DATA_VERSION` stays 5 and `src/normalise.js` is untouched.
- No bank detection or per-bank settings, and no bank named in code. Text that doesn't fit the rule is shown as it is today.
- The threshold is `repeatedNameColumn: 22` in `src/tuning.js`. Code never hard-codes it.
- The import preview and "Check possible duplicates" (`src/ui/import.js:468` and `:638`) keep the bank's exact text.
- Test data is made up. Nothing from `fixtures/` goes in code, tests, docs or commits.
- Build DOM with `h()`. No HTML-string APIs or network code.
- Never run `npm install` or `npm ci`. Run browser tests under `caffeinate -diu`, with at most 4 workers.
- Never weaken an existing test. An expected string may change only where the spec changes what is shown.
- Work only in this worktree. End commit messages with the session's `Co-Authored-By` line.

## Review Focus

- A description whose last word happens to start like the name (`TRANSFER TO SAMPLE SAVINGS T`) must keep that word (Task 1).
- A name that is only the start of a longer word (`ART`, then `Artisan Bakery`) must not be cut mid-word (Task 1).
- A name the user typed that contains a repeat must stay as typed (Task 1).
- A user who types the text they see into Search must find the row (Task 2).
- Two buckets differing only in a cut-off amount show the same name, and both must still be listed and usable (Task 2).

---

### Task 1: The rule, and names and descriptions that use it

**Files:**
- Modify: `src/bucket-name.js`, `src/tuning.js`
- Modify (callers, new last argument): `src/ui/transactions.js`, `src/ui/categorise.js`, `src/ui/category-view.js`, `src/ui/category-explorer.js`, `src/ui/transfers.js`, `src/ui/typical.js`, `src/ui/buckets.js`, `src/ui/import.js`, `tests/e2e/helpers.js`
- Test: `tests/unit/bucket-name.test.js`, `tests/unit/tuning.test.js`

**Interfaces:**
- Consumes: `normalise(rawText)` from `src/normalise.js`.
- Produces, in `src/bucket-name.js`:
  - `Named`: `{displayName: string, keys: string[], exampleRawTexts: string[]}`
  - `ShowTuning`: `{keepCapitals: string[], repeatedNameColumn: number}`. Callers pass `app.tuning` whole.
  - `withoutRepeat(rawText: string, column: number): string`
  - `shownName(bucket: Named, tuning: ShowTuning): string`
  - `isBucketName(rawText: string, bucket: Named, tuning: ShowTuning): boolean`
  - `shownText(rawText: string, bucket: Named | undefined, tuning: ShowTuning): string`

- [ ] **Step 1: Write the failing tests**

In `tests/unit/tuning.test.js`, add `'repeatedNameColumn'` to `KEYS` and to the "integers of at least 1" list.

In `tests/unit/bucket-name.test.js`, change the two existing wrappers to pass `tuning`, with `exampleRawTexts: []` on their buckets. The existing assertions stay as they are. Then add:

```js
const pad = (/** @type {string} */ name) => name.padEnd(22);

test('a repeated name is left out', () => {
  const cases = [
    [`${pad('EXAMPLE BAKERY')}Example Bakery, Leeds`, 'EXAMPLE BAKERY, Leeds'],
    [`${pad('SAMPLE CAFE')}Sample Cafe, Ghent\t4.`, 'SAMPLE CAFE, Ghent'],       // cut-off amount
    [`${pad('SAMPLE CAFE')}Sample Cafe\t4.50`, 'SAMPLE CAFE'],
    ['EXAMPLEONLINEBOOKSHOPS\tExampleonlinebookshop', 'EXAMPLEONLINEBOOKSHOPS'], // cut-off copy
    ['EXAMPLE FURNITURE LTD Example Furniture Ltd,', 'EXAMPLE FURNITURE LTD'],   // one space
    [`${pad('MADE UP, THANKS')}Made Up, Thanks\t\t\t`, 'MADE UP, THANKS'],       // comma in the name
    ['INVENTED TOLL 1234567890\tInvented Toll 12345', 'INVENTED TOLL 1234567890'],
    ['SAMPLE   7654321098765\tSample   765432', 'SAMPLE   7654321098765'],
  ];
  for (const [raw, expected] of cases) assert.equal(withoutRepeat(raw, 22), expected);
});

test('text without a repeated name is left alone', () => {
  for (const raw of ['', 'BORA BORA', 'EXAMPLE ENERGY', 'TRANSFER TO SAMPLE SAVINGS T',
    `${pad('ART')}Artisan Bakery, York`, `${pad('EXAMPLE BAKERY')}Leeds  `]) {
    assert.equal(withoutRepeat(raw, 22), raw);
  }
});

const BAKERY = `${pad('EXAMPLE BAKERY')}Example Bakery, Leeds`;
const KEY = 'EXAMPLE BAKERY EXAMPLE BAKERY, LEEDS';
const bakery = { displayName: KEY, keys: [KEY], exampleRawTexts: ['CARD PURCHASE OTHER', BAKERY] };

test('a bucket name leaves out the repeat, using an example', () => {
  assert.equal(shownName(bakery, tuning), 'Example Bakery, Leeds');
  assert.equal(shownText(BAKERY, bakery, tuning), 'Example Bakery, Leeds');
  assert.equal(isBucketName(BAKERY, bakery, tuning), true);
});

test('a bucket name with no matching example is shown whole', () => {
  assert.equal(shownName({ ...bakery, exampleRawTexts: [] }, tuning), 'Example Bakery Example Bakery, Leeds');
});

test('a typed name is never shortened, and its text still leaves out the repeat', () => {
  const typed = { ...bakery, displayName: 'Bakery treats         Bakery treats' };
  assert.equal(shownName(typed, tuning), typed.displayName);
  assert.equal(shownText(BAKERY, typed, tuning), 'EXAMPLE BAKERY, Leeds');
  assert.equal(shownText(BAKERY, undefined, tuning), 'EXAMPLE BAKERY, Leeds');
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `node --test tests/unit/bucket-name.test.js tests/unit/tuning.test.js`
Expected: FAIL, as `withoutRepeat` isn't exported and `repeatedNameColumn` is missing.

- [ ] **Step 3: Add the setting to `src/tuning.js`**, after `keepCapitals`:

```js
  repeatedNameColumn: 22,     // descriptions: a second copy of the name starting after character N is left out
```

- [ ] **Step 4: Implement in `src/bucket-name.js`**

The matching has choices the tests don't settle, so use this body (it has been tried against real statements):

```js
export function withoutRepeat(rawText, column) {
  for (const { index } of rawText.matchAll(/(?<=\s)\S/g)) {
    if (index < column) continue;
    const first = rawText.slice(0, index).trimEnd();
    let i = 0;
    let j = index;
    let same = 0; // characters matched, ignoring capitals and spacing
    while (i < first.length) {
      while (/\s/.test(first[i])) i++;
      while (/\s/.test(rawText[j] ?? '')) j++;
      if (j >= rawText.length) break;
      if (first[i].toUpperCase() !== rawText[j].toUpperCase()) { same = 0; break; }
      i++; j++; same++;
    }
    if (same === 0) continue;
    if (i >= first.length) {
      if (/[\p{L}\p{N}]/u.test(rawText[j] ?? '')) continue; // the start of a longer word
      return (first + rawText.slice(j).split('\t')[0]).replace(/[,\s]+$/, '');
    }
    if (same * 2 >= first.replace(/\s/g, '').length) return first; // a cut-off copy
  }
  return rawText;
}
```

- Add an unexported helper for a bucket's name in capitals. For a `displayName` in `keys`, find the first example where `normalise(example) === displayName` and return `normalise(withoutRepeat(example, column))`. Return `displayName` when there is no such example, or when `withoutRepeat` leaves the example unchanged.
- `shownName` puts that name in ordinary case, with today's word rules. A typed name returns at once, as now.
- `isBucketName` compares `withoutRepeat(rawText)` with that name, ignoring capitals and extra spaces as now.
- `shownText` returns `shownName` when `isBucketName`, else `withoutRepeat(rawText)`.
- Update the comments that say other text stays exactly as the bank wrote it.

- [ ] **Step 5: Update the callers**

Pass `app.tuning` in place of `app.tuning.keepCapitals` everywhere (`grep -rn keepCapitals src/ui tests/e2e` finds them all), including `oneOffList` in `typical.js`. In `categorise.js:292`, call `isBucketName(t.rawText, bucket, app.tuning)`, passing `app` into `examples`, and show `withoutRepeat(t.rawText, app.tuning.repeatedNameColumn)`, keeping `title: t.rawText`. In `tests/e2e/helpers.js`, `shown` passes `exampleRawTexts: []`.

- [ ] **Step 6: Run the checks**

Run: `npm test && npm run types && npm run banned`
Expected: all pass, and `grep -rn "tuning.keepCapitals" src/ui tests/e2e` prints nothing.

- [ ] **Step 7: Commit** with the message `Leave out a description's repeated name`.

### Task 2: The remaining screens, browser tests and design document

**Files:**
- Modify: `src/ui/counts-as.js:100` and `:346`, `src/ui/transfers.js:101-126` and its two `pairItem` calls
- Modify: `docs/superpowers/specs/2026-11-04-living-costs-design.md` (Bucket names paragraph, and the tuning list)
- Create: `tests/e2e/repeated-descriptions.spec.js`

**Interfaces:**
- Consumes: `shownText(rawText, bucket, app.tuning)` from Task 1.
- Produces: `pairItem(a, b, app, accounts, ...actions)` and `side(t, app, accounts)`, private to `transfers.js`.

- [ ] **Step 1: Write the failing browser tests**

Follow `transactions.spec.js` for `trackCspViolations` in `beforeEach` and the `__csp` check in `afterEach`. In `beforeEach`, write this file to `testInfo.outputPath('repeats.csv')` and import it with `importFiles`, as a new card account with the `card` mapping:

```js
const pad = (name) => name.padEnd(22);
const BAKERY = `${pad('EXAMPLE BAKERY')}Example Bakery, Leeds`;
const CSV = ['"Transaction Date","Transaction Cleared Date","Transaction Type","Transaction Description","Transaction Amount"',
  `"02/09/2026","03/09/2026","Purchase","${BAKERY}","90.00"`,
  `"03/09/2026","04/09/2026","Purchase","${pad('SAMPLE CAFE')}Sample Cafe, Ghent\t4.","4.10"`,
  `"04/09/2026","05/09/2026","Purchase","${pad('SAMPLE CAFE')}Sample Cafe, Ghent\t7.","7.20"`,
  '"05/09/2026","06/09/2026","Purchase","INVENTED TOLL 1234567890\tInvented Toll 12345","3.00"',
  '"06/09/2026","07/09/2026","Purchase","BORA BORA","12.00"'].join('\n');
```

Tests:

- `descriptions show the name once`: on Transactions, the `.raw` texts, newest first, are exactly `['Bora Bora', 'INVENTED TOLL 1234567890', 'Sample Cafe, Ghent', 'Sample Cafe, Ghent', 'Example Bakery, Leeds']`. The stored `rawText` for the bakery is still `BAKERY`. `expectNoAxeViolations` passes.
- `searching for the text as shown finds the row`: typing `Example Bakery, Leeds` gives `Showing 1 of 1.`
- `the split dialog and Counts as use the shown text`: the select with the exact accessible name `Counts as for Example Bakery, Leeds on 02/09/2026` exists. Choosing `Split…` on it opens a dialog whose `.raw` text is `Example Bakery, Leeds`.
- `bucket names show the name once`: the Categorise `#card-heading` is `Example Bakery, Leeds`. Buckets lists that name once and `Sample Cafe, Ghent` twice. Setting the category of the first `Sample Cafe, Ghent` changes only one stored bucket.
- `transfers show the name once`: import a second file into a new bank account with the `bankA` mapping, holding one £90.00 credit on 03/09/2026 (columns as in `import.spec.js:460-462`). The suggested pair's `.side` for the card shows `Example Bakery, Leeds`.
- `the import preview keeps the bank's text`: with the mapping form filled by `fillMapping(..., { submit: false })` for another new account, the preview contains a `.raw` whose `textContent` equals `BAKERY`. Use a copy of the CSV with one extra row, so the identical-file check doesn't block it.

- [ ] **Step 2: Run them to see the right ones fail**

Run: `caffeinate -diu npx playwright test repeated-descriptions --workers=4`
Expected: the split dialog and transfers tests FAIL, showing the bank's text. The others pass from Task 1.

- [ ] **Step 3: Use `shownText` in `counts-as.js` and `transfers.js`**

- `counts-as.js`: both places show `shownText(t.rawText, bucket, app.tuning)`. The select's bucket comes from its `ctx`; the dialog looks it up in `app.store.state.buckets`.
- `transfers.js`: `side` looks up the bucket in `app.store.state.buckets` and shows `shownText`.

- [ ] **Step 4: Run the tests again**

Run: `caffeinate -diu npx playwright test repeated-descriptions --workers=4`
Expected: PASS.

- [ ] **Step 5: Update the main design**

In the Bucket names paragraph, replace "Any other statement text stays exactly as the bank wrote it." with: "A name the bank repeats within one description is shown once, in lists and in bucket names (see `2026-12-31-repeated-descriptions-design.md`). Any other statement text stays exactly as the bank wrote it, and the import preview and duplicate check always show the bank's exact text." Add `repeatedNameColumn` to the document's `src/tuning.js` listing.

- [ ] **Step 6: Run every check**

Run: `npm run banned && npm test && npm run types && caffeinate -diu npx playwright test --workers=4`
Expected: all pass. An existing browser test may fail because it expects the bank's capitals in the split dialog, in Transfers or in a Counts as name. Update that string only, and list it in the pull request.

- [ ] **Step 7: Commit** with the message `Show a repeated name once in splits and transfers`.

- [ ] **Step 8: Push the branch and open a pull request**

The description says that this is display only with no `DATA_VERSION` change, that two buckets can show the same name, that the import screens keep the bank's text, and that the normaliser change is left for later. Don't merge it.
