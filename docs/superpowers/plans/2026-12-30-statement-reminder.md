# Statement Reminder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A dot on the Accounts nav button from the 7th of each month while any account is missing a statement that should be out, with a "Ready to import" list on the Accounts screen.

**Architecture:** A new pure module, `src/statements.js`, works out each account's next statement end from its batches' `coversTo` dates, and which accounts are ready on a given day. The nav and the Accounts screen both call it on each redraw, so they always agree. Two optional account fields record a skipped check and reminders off, which takes `DATA_VERSION` to 5.

**Tech Stack:** Plain ES modules with JSDoc types, IndexedDB, `node:test`, Playwright with axe. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-30-statement-reminder-design.md`

## Global Constraints

- No network code, runtime dependencies, URLs or HTML-string APIs. Build DOM with `h()`.
- Never run `npm install` or `npm ci`.
- Test data is made up. Nothing from `fixtures/` goes in code, tests, docs or commits.
- The check day (7) and the 5-day allowance come from `src/tuning.js`. No other file hard-codes them.
- Pure code takes today as a `YYYY-MM-DD` string. Only `src/ui/` reads the clock, with `localDay(new Date())`.
- Exact copy: `Ready to import`; `covered to 30/11/2026, next to about 31/12/2026`; `Skip this month`; `Stop reminding`; `Reminders are off`; `Turn reminders on`; accessible name `Accounts, statements ready to import`.
- No nav button changes size or position when a dot appears or goes.
- Whether an account is ready is never stored.
- Work only in this worktree. End commit messages with the session's `Co-Authored-By` line.

## Review Focus

- Two files that end in the same month, such as a half month and then the full month, are one statement. They must not make a usual end day alone (Task 2).
- An older statement imported after newer ones must not move "covered to" back (Task 2).
- A skip must end at the next check, even if the account is still behind (Task 2).
- In the first days of a month, before the 7th, last month's list must stay, including across the year end (Task 2).
- Importing the last listed account must clear both the list and the dot without a reload (Task 3).

---

### Task 1: Account fields and data version 5

**Files:**
- Modify: `src/types.js` (`Account`), `src/version.js`, `src/migrate.js` (`STEPS`), `src/backup.js` (`readAccount`), `src/accounts.js`, `tests/fixtures/backups/make.js`
- Create: `tests/fixtures/backups/v5.json`, `tests/fixtures/backups/v5.expected.json` (both generated)
- Test: `tests/unit/accounts.test.js`, `tests/unit/backup.test.js`, `tests/unit/versions.test.js` (`PINNED`), `tests/e2e/upgrade.spec.js:40,54,67`

**Interfaces:**
- Produces: `Account.skippedCheck?: string`, the `YYYY-MM` of the monthly check that was skipped.
- Produces: `Account.remindersOff?: true`. Missing means reminders are on.
- Produces, in `src/accounts.js`:
  - `skipCheck(state: State, accountId: string, month: string): Changes`
  - `setReminders(state: State, accountId: string, on: boolean): Changes`

- [ ] **Step 1: Write the failing tests**

`tests/unit/accounts.test.js`:

```js
test('skipping a check records its month', () => {
  assert.deepEqual(skipCheck(state(), 'A', '2027-01'),
    { put: { accounts: [{ ...acct('A', 'bank'), skippedCheck: '2027-01' }] } });
});

test('reminders turn off and on again, leaving no field behind', () => {
  const s = state();
  const off = { ...acct('A', 'bank'), remindersOff: true };
  assert.deepEqual(setReminders(s, 'A', false), { put: { accounts: [off] } });
  s.accounts[0] = off;
  assert.deepEqual(setReminders(s, 'A', true), { put: { accounts: [acct('A', 'bank')] } });
});

test('reminder changes that change nothing, or name an unknown or placeholder account, are empty', () => {
  const s = state();
  s.accounts[0].skippedCheck = '2027-01';
  assert.deepEqual(skipCheck(s, 'A', '2027-01'), {});
  assert.deepEqual(setReminders(s, 'A', true), {});
  for (const id of ['P', 'nope']) {
    assert.deepEqual(skipCheck(s, id, '2027-01'), {});
    assert.deepEqual(setReminders(s, id, false), {});
  }
});
```

`tests/unit/backup.test.js`: change the three pinned `4`s to `5`. Give `base()`'s account `a1` `skippedCheck: '2026-10'` and `a2` `remindersOff: true`, so the existing round-trip tests cover both. Then add:

```js
test('reminder fields are checked', () => {
  for (const bad of ['2026-13', '2026-1', '2026-10-07', 5, null]) {
    const b = /** @type {any} */ (base());
    b.accounts[0].skippedCheck = bad;
    assert.deepEqual(errorsOf(b), ['Account 1 has a missing or invalid skipped reminder.'], String(bad));
  }
  for (const bad of [false, 'yes', null]) {
    const b = /** @type {any} */ (base());
    b.accounts[1].remindersOff = bad;
    assert.deepEqual(errorsOf(b), ['Account 2 has a missing or invalid reminder setting.'], String(bad));
  }
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `node --test tests/unit/accounts.test.js tests/unit/backup.test.js`
Expected: FAIL. `skipCheck` isn't exported, and `DATA_VERSION` is 4.

- [ ] **Step 3: Implement the fields**

- `types.js`: add both fields to `Account`.
- `accounts.js`: add the two functions, following `setAccountKind`. Update the file's header comment.
- `backup.js`, `readAccount`: validate each field only if present, and copy it only if valid. The labels for `c.need` are `skipped reminder` and `reminder setting`. A valid month is `YYYY-MM` with month 01 to 12.
- `version.js`: `DATA_VERSION = 5`.
- `migrate.js`: a step with `to: 5` that returns `{ ...doc }`, with a comment that missing fields mean not skipped and reminders on.
- `upgrade.spec.js`: the three expected versions become 5. Leave the versions passed to `patchSettings` alone.

- [ ] **Step 4: Freeze version 5**

In `make.js`, before `buildBackup`, apply `skipCheck` for month `2026-10` to the first bank account and `setReminders(..., false)` to the first card account. Leave `factsOf` alone, because the older frozen facts are compared with it exactly. Then:

Run: `node tests/fixtures/backups/make.js`
Expected: `Wrote …/v5.json` and `Wrote …/v5.expected.json`

In `versions.test.js`, set `PINNED.dataVersion` to 5. The hash stays the same, because the normaliser and fingerprints haven't changed.

- [ ] **Step 5: Check**

Run: `npm test && npm run types && npx playwright test upgrade backup`
Expected: all pass. `git status` shows no change to the v2, v3 or v4 fixture files.

- [ ] **Step 6: Commit**

```bash
git add src tests
git commit -m "Accounts can skip a statement check or turn reminders off (data version 5)"
```

---

### Task 2: Working out which statements are ready

**Files:**
- Create: `src/statements.js`, `tests/unit/statements.test.js`
- Modify: `src/tuning.js`, `tests/unit/tuning.test.js`

**Interfaces:**
- Consumes: `Account.skippedCheck`, `Account.remindersOff` from Task 1.
- Produces, in `src/tuning.js`: `statementCheckDay: 7` and `statementEndDays: 5`, each with a one-line comment like its neighbours.
- Produces, in `src/statements.js`:
  - `latestCheck(today: string, checkDay: number): string`: the date of the latest monthly check on or before today. Its `monthOf` is the value stored in `skippedCheck`.
  - `usualEndDay(ends: string[], allowance: number): number | null`: 1 to 27, 31 for the last day of the month, or null for no pattern.
  - `nextStatementEnd(ends: string[], allowance: number): string`: `ends` is not empty, and may be in any order.
  - `statementsReady(state: State, tuning: {statementCheckDay: number, statementEndDays: number}, today: string): {account: Account, coveredTo: string, nextEnd: string}[]`: in `state.accounts` order.

- [ ] **Step 1: Write the failing tests**

`tests/unit/tuning.test.js`: add both keys to `KEYS`. Assert that `statementCheckDay` is an integer from 1 to 28, and `statementEndDays` an integer from 0 to 13, so that two allowances never fill a month.

`tests/unit/statements.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, applyToState } from '../../src/changes.js';
import { skipCheck, setReminders } from '../../src/accounts.js';
import { undoBatches } from '../../src/import.js';
import { latestCheck, usualEndDay, nextStatementEnd, statementsReady } from '../../src/statements.js';

const TUNING = { statementCheckDay: 7, statementEndDays: 5 };
const acct = (id, kind = 'bank') => ({ id, name: id, currency: 'GBP', kind, repaymentBucketIds: [] });

/** State with one account per entry, and one batch per end date. @param {Record<string, string[]>} ends */
function build(ends, kind = 'bank') {
  const s = emptyState();
  applyToState(s, { put: {
    accounts: Object.keys(ends).map((id) => acct(id, kind)),
    batches: Object.entries(ends).flatMap(([id, list]) => list.map((to, i) => ({
      id: `${id}${i}`, importId: `${id}${i}`, accountId: id, fileName: 'x.csv', fileHash: `${id}${i}`,
      importedAt: '2026-12-15T00:00:00.000Z', rowCount: 1, coversFrom: '2026-01-01', coversTo: to,
    }))),
  } });
  return s;
}
const ready = (s, today) => statementsReady(s, TUNING, today).map((r) => r.account.id);

test('the latest check is the 7th of this month, or of last month before then', () => {
  assert.equal(latestCheck('2027-01-07', 7), '2027-01-07');
  assert.equal(latestCheck('2027-01-06', 7), '2026-12-07');
  assert.equal(latestCheck('2027-01-31', 7), '2027-01-07');
});

// The spec's table: imports end, next end, the last day not listed, the first day listed.
for (const [name, ends, next, before, from] of /** @type {[string, string[], string, string, string][]} */ ([
  ['month ends', ['2026-10-31', '2026-11-30', '2026-12-31'], '2027-01-31', '2027-02-06', '2027-02-07'],
  ['a half month last', ['2026-10-31', '2026-11-30', '2026-12-14'], '2026-12-31', '2027-01-06', '2027-01-07'],
  ['a card near the 5th', ['2026-10-05', '2026-11-04', '2026-12-05'], '2027-01-05', '2027-01-06', '2027-01-07'],
  ['the 10th', ['2026-10-10', '2026-11-10', '2026-12-10'], '2027-01-10', '2027-02-06', '2027-02-07'],
  ['one long file', ['2026-12-20'], '2027-01-20', '2027-02-06', '2027-02-07'],
])) {
  test(`next statement: ${name}`, () => {
    assert.equal(nextStatementEnd(ends, 5), next);
    assert.equal(nextStatementEnd([...ends].reverse(), 5), next, 'in any order');
    assert.deepEqual(ready(build({ A: ends }), before), []);
    assert.deepEqual(ready(build({ A: ends }), from), ['A']);
  });
}

test('usual end day', () => {
  assert.equal(usualEndDay(['2026-10-05', '2026-11-04', '2026-12-05'], 5), 5);
  assert.equal(usualEndDay(['2027-01-31', '2027-02-28', '2027-03-31'], 5), 31);
  assert.equal(usualEndDay(['2026-10-31', '2026-12-01', '2026-12-31'], 5), 31, 'either side of a month end');
  assert.equal(usualEndDay(['2026-12-20'], 5), null, 'one import');
  assert.equal(usualEndDay(['2026-12-29', '2026-12-31'], 5), null, 'two files for one month');
  assert.equal(usualEndDay(['2026-11-30', '2026-12-01'], 5), null, 'two files for one month end');
  assert.equal(usualEndDay(['2026-09-30', '2026-10-31', '2026-11-14', '2026-12-15'], 5), null, 'exactly half');
});

test('an end up to 5 days before the usual day is that statement; 6 days before is not', () => {
  const past = ['2026-08-31', '2026-09-30', '2026-10-31'];
  assert.equal(nextStatementEnd([...past, '2026-11-25'], 5), '2026-12-31');
  assert.equal(nextStatementEnd([...past, '2026-11-24'], 5), '2026-11-30');
});

test('short months', () => {
  assert.equal(nextStatementEnd(['2027-01-31'], 5), '2027-02-28');
  assert.equal(nextStatementEnd(['2026-12-31', '2027-01-31'], 5), '2027-02-28');
  assert.equal(nextStatementEnd(['2028-01-31'], 5), '2028-02-29');
});

test('an older statement imported later does not move "covered to" back', () => {
  const [r] = statementsReady(build({ A: ['2026-11-30', '2026-09-30', '2026-10-31'] }), TUNING, '2027-01-07');
  assert.equal(r.coveredTo, '2026-11-30');
  assert.equal(r.nextEnd, '2026-12-31');
});

test('a skip lasts until the next check, including the days before it', () => {
  const s = build({ A: ['2026-11-30'], B: ['2026-11-30'] });
  applyToState(s, skipCheck(s, 'A', '2027-01'));
  assert.deepEqual(ready(s, '2027-01-07'), ['B']);
  assert.deepEqual(ready(s, '2027-02-06'), ['B']);
  assert.deepEqual(ready(s, '2027-02-07'), ['A', 'B']);
});

test('reminders off, then on', () => {
  const s = build({ A: ['2026-11-30'] });
  applyToState(s, setReminders(s, 'A', false));
  assert.deepEqual(ready(s, '2027-06-07'), []);
  applyToState(s, setReminders(s, 'A', true));
  assert.deepEqual(ready(s, '2027-06-07'), ['A']);
});

test('accounts with no imports and placeholders are never listed', () => {
  assert.deepEqual(ready(build({ A: [] }), '2027-01-07'), []);
  assert.deepEqual(ready(build({ P: ['2026-11-30'] }, 'placeholder'), '2027-01-07'), []);
});

test('undoing the latest import lists the account again', () => {
  const s = build({ A: ['2026-10-31', '2026-11-30', '2026-12-31'] });
  assert.deepEqual(ready(s, '2027-01-07'), []);
  applyToState(s, undoBatches(s, ['A2']));
  assert.deepEqual(ready(s, '2027-01-07'), ['A']);
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `node --test tests/unit/statements.test.js tests/unit/tuning.test.js`
Expected: FAIL. `src/statements.js` doesn't exist, and the tuning keys are missing.

- [ ] **Step 3: Implement `src/statements.js` and the tuning values**

The tests don't settle how the usual day is chosen:

- An **occurrence** of day `d` in a month is that day, or the month's last day if `d` is 31.
- The candidates are the days of `ends`, with 28 or later read as 31.
- For each candidate, match each end to its nearest occurrence, looking at the previous, same and next month. The end is **near** if that is at most `allowance` days away.
- A candidate qualifies if its near ends match at least two different occurrences and are more than half of all the ends.
- Choose the candidate with the most near ends, then the smallest total distance, then the later day.

`nextStatementEnd` returns the first occurrence more than `allowance` days after the latest end. With no usual day, it returns the same day a month later, or the last day of a shorter month. Use the helpers in `src/dates.js`.

- [ ] **Step 4: Run them and see them pass**

Run: `npm test && npm run types && npm run banned`
Expected: all pass

- [ ] **Step 5: Commit**

```bash
git add src tests
git commit -m "Work out which accounts have a statement ready to import"
```

---

### Task 3: The dot, the list and the docs

**Files:**
- Create: `tests/e2e/statement-reminder.spec.js`
- Modify: `src/ui/nav.js`, `src/ui/accounts.js`, `styles.css:135-145`, `tests/e2e/backup-dot.spec.js` (class name), `CLAUDE.md`, `docs/superpowers/specs/2026-11-04-living-costs-design.md`

**Interfaces:**
- Consumes: `statementsReady`, `latestCheck` (Task 2); `skipCheck`, `setReminders` (Task 1).
- Produces: a CSS class `dot` on a `.nav-row button`, which replaces `unbacked` for both buttons.

- [ ] **Step 1: Write the failing browser tests**

In `backup-dot.spec.js`, change the three `/\bunbacked\b/` class checks to `/\bdot\b/`.

In `statement-reminder.spec.js`, use `page.clock.setFixedTime` before `goto`, and the same CSP `beforeEach` and `afterEach` as `backup-dot.spec.js`. A `setup(page)` helper imports `bank-a-current.csv` with `FIXTURE_ACCOUNTS.bankA`, covering `01/11/2025` to `30/11/2026`, and `card.csv` with `FIXTURE_ACCOUNTS.card`, covering `01/11/2025` to `05/12/2026`. With one import each, the next ends are 30/12/2026 and 05/01/2027.

`expectReady(page, names)` asserts the list and the dot together:
- With names: the `Ready to import` region has exactly those list items in order, and the Accounts button has class `dot` and accessible name `Accounts, statements ready to import`.
- With none: there is no such region, the button has no `dot` class, and its accessible name is `Accounts`.

| Test | Steps and assertions |
|---|---|
| `the dot and list start on the 7th` | On `2027-01-06T12:00:00`, `setup`, then none ready. Set `2027-01-07T12:00:00` and reload: the dot shows before Accounts is opened. Open Accounts: both are ready, and the items contain `covered to 30/11/2026, next to about 30/12/2026` and `covered to 05/12/2026, next to about 05/01/2027`. The region comes before the `Import statements` region. |
| `importing clears an account, and the last one clears the dot` | On 7 Jan with both ready, choose `bank-b-2026-08.csv` and check that the region is hidden during the import, then cancel. Skip the card. Then store a batch for the bank account with `writeStore` that covers `2026-12-01` to `2026-12-31`, and reload: none ready. |
| `an import through the screen updates the dot without a reload` | On 7 Jan, import only `card.csv`, covering `01/11/2025` to `05/12/2026`: ready. Undo it and import it again covering to `05/01/2027`: none ready, with no reload. |
| `skip lasts until the next check` | On 7 Jan, click `Skip this month, Credit card`: only the bank account is ready, and focus is on the screen's h2. Reload: the same. Set `2027-02-07T12:00:00` and reload: both are ready. |
| `stop reminding, and turn it back on` | On 7 Jan, click `Stop reminding, Credit card`: only the bank account is ready. The card's section says `Reminders are off`. Click `Turn reminders on, Credit card`: both are ready, and that text is gone. |
| `the dot never moves a nav button` | As in `backup-dot.spec.js`, compare every nav button's box between 6 Jan and 7 Jan, at 1280px and 320px, on Help and on Accounts. No sideways scroll at 320px. |
| `the list is accessible in both themes and at 320px` | On 7 Jan with both ready and one account stopped, run `expectNoAxeViolations` on Accounts in light and dark, at 1280px and 320px. No sideways scroll at 320px. |

- [ ] **Step 2: Run them and see them fail**

Run: `npx playwright test statement-reminder backup-dot`
Expected: FAIL. There is no `dot` class and no `Ready to import` region.

- [ ] **Step 3: Implement the dot**

- `styles.css`: rename `.unbacked` to `.dot`, and make its comment cover both uses.
- `nav.js`: add `setDot(button: HTMLElement, on: boolean, name: string): void`, which toggles `dot` and sets or removes `aria-label`. Use it for Backup, with its existing name, and for Accounts, which is on when `statementsReady(state, app.tuning, localDay(new Date()))` isn't empty. Update the file's header comment and `updateNav`'s doc comment.

- [ ] **Step 4: Implement the list and the account card**

In `src/ui/accounts.js`:

- `readyList(app: App): HTMLElement | null`: a `section.card` labelled by an `h3`, `Ready to import`, with a `ul` of one `li` per account. Each has the account's name, the covered text, and the two buttons in `.actions`. `render` puts it between the `h2` and the import section, only when no import is active and the list isn't empty.
- Buttons are `secondary` with `data-saves` and save through `whileSaving(section, …)`. Their `aria-label`s are `Skip this month, <name>` and `Stop reminding, <name>`. Skip stores `monthOf(latestCheck(today, app.tuning.statementCheckDay))`. Build the changes inside the save.
- `accountCard`: when `remindersOff` is set, show `Reminders are off` and a `Turn reminders on` button, with `aria-label` `Turn reminders on, <name>`.
- Focus needs no new code. `app.rerender` already falls back to the h2.
- Update the file's header comment.

- [ ] **Step 5: Run them and see them pass**

Run: `npx playwright test statement-reminder backup-dot`
Expected: PASS

- [ ] **Step 6: Update the docs**

- `CLAUDE.md`, In scope, after the Backup dot line: `- A dot on the Accounts button from the 7th of each month while an account is missing a statement that should be out, with a list on Accounts to import, skip or stop reminding`.
- `CLAUDE.md` and the main design doc: add `skippedCheck?, remindersOff?` to `Account`.
- Main design doc: add both tuning values to the tuning listing. In the navigation paragraph, describe the Accounts dot after the Backup one, link the spec, and change "Both are refreshed on every redraw" to "All of these are refreshed on every redraw".

- [ ] **Step 7: Run every check**

Run: `npm run check`
Expected: banned patterns, unit tests, types and all browser tests pass. Fixture dates end in October 2026, so the Accounts dot now shows in many existing tests. If one fails because it finds the Accounts button by its exact name, use `navButton` from `helpers.js`.

- [ ] **Step 8: Commit**

```bash
git add src styles.css tests CLAUDE.md docs
git commit -m "Accounts button: a dot when statements are ready to import"
```

The PR description ends with the `data-v5` tag reminder from the checklist in `src/migrate.js`.
