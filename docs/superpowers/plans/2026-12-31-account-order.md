# Account Order Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** List accounts by kind, then name, with cards that aren't imported last, everywhere accounts are listed.

**Architecture:** One comparison function, `compareAccounts`, in `src/accounts.js`. `rowsToState` sorts accounts as they load, and `applyToState` sorts them again after any account is saved. Screens already follow `state.accounts`, so no screen changes.

**Tech Stack:** Browser ES modules with JSDoc types, `node:test`, Playwright with `@axe-core/playwright`.

**Spec:** `docs/superpowers/specs/2026-12-31-account-order-design.md`

## Global Constraints

- Kind order: `bank`, `card`, `savings`, `placeholder`. Then `compareNames` on the name, then `cmp` on the ID.
- No change to stored data, the backup format or `DATA_VERSION`.
- No edits under `src/ui/`, no new controls and no new dependencies.
- Never run `npm install` or `npm ci`. `node_modules` is a symlink to the main checkout's.
- Test accounts are made up. Take nothing from `fixtures/` or from the owner's screenshot.
- Work only in this worktree, on branch `account-order`. Run long commands under `caffeinate -diu`, with at most 4 Playwright workers.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

- **Names differing only in case, or identical:** the order is the same on every load (Task 1).
- **A newly added account:** it goes straight to its place, without waiting for a reload (Task 1).
- **Restoring a backup or upgrading data whose accounts are in another order:** the order is right straight away. Both go through `applyToState` with every account at once (Task 1).
- **A kind change that fails to save:** the row stays where it was, and the menu shows the old kind (Task 2).
- **Importing a file that matches an account low in the order:** the match is still offered first (Task 2).

---

### Task 1: Keep accounts sorted

**Files:**
- Modify: `src/accounts.js`, `src/db.js` (`rowsToState`), `src/changes.js` (`applyToState`)
- Test: `tests/unit/accounts.test.js`

**Interfaces:**
- Produces: `compareAccounts(a: Account, b: Account): number`, exported from `src/accounts.js`. `state.accounts` is in this order after `rowsToState`, and after any `applyToState` that puts accounts.

- [ ] **Step 1: Write the failing tests** in `tests/unit/accounts.test.js`

Add `compareAccounts` to the existing import from `accounts.js`, `applyToState` to the import from `changes.js`, and import `rowsToState` from `../../src/db.js`.

```js
const named = (id, kind, name) => ({ ...acct(id, kind), name });
// In the right order. The IDs run the other way, so ID order fails.
const ORDERED = [
  named('a9', 'bank', 'Bank A current'),
  named('a8', 'bank', 'bank B joint'),
  named('a7', 'bank', 'Bank C'),
  named('a6', 'card', 'Card one'),
  named('a5', 'card', 'card two'),
  named('a4', 'savings', 'A savings'),
  named('a3', 'placeholder', 'Another card'),
  named('a2', 'placeholder', 'Zed card'),
];
const ids = (accounts) => accounts.map((a) => a.id);
const sortedState = () => {
  const s = emptyState();
  applyToState(s, { put: { accounts: ORDERED.toReversed() } });
  return s;
};

test('accounts sort by kind, then name ignoring case, with cards not imported last', () => {
  assert.deepEqual(ids(ORDERED.toReversed().sort(compareAccounts)), ids(ORDERED));
});

test('accounts whose names differ only in case, or not at all, sort by id', () => {
  const same = [named('x1', 'bank', 'Joint'), named('x2', 'bank', 'joint'), named('x3', 'bank', 'Joint')];
  assert.deepEqual(ids(same.toReversed().sort(compareAccounts)), ['x1', 'x2', 'x3']);
});

test('loaded accounts are sorted', () => {
  const rows = {
    settings: [], accounts: ORDERED.toReversed(), batches: [], transactions: [], buckets: [],
    rules: [], categories: [], overrides: [], transferPairs: [],
  };
  assert.deepEqual(ids(rowsToState(rows).accounts), ids(ORDERED));
});

test('accounts stay sorted when they are all put at once, as a restore does', () => {
  assert.deepEqual(ids(sortedState().accounts), ids(ORDERED));
});

test('accounts stay sorted after adding, renaming, changing kind and deleting', () => {
  const s = sortedState();
  applyToState(s, { put: { accounts: [named('a1', 'card', 'Card three')] } });
  assert.deepEqual(ids(s.accounts), ['a9', 'a8', 'a7', 'a6', 'a1', 'a5', 'a4', 'a3', 'a2']);
  applyToState(s, { put: { accounts: [named('a9', 'bank', 'Your bank')] } });
  assert.deepEqual(ids(s.accounts), ['a8', 'a7', 'a9', 'a6', 'a1', 'a5', 'a4', 'a3', 'a2']);
  applyToState(s, setAccountKind(s, 'a8', 'savings'));
  assert.deepEqual(ids(s.accounts), ['a7', 'a9', 'a6', 'a1', 'a5', 'a4', 'a8', 'a3', 'a2']);
  applyToState(s, { del: { accounts: ['a6'] } });
  assert.deepEqual(ids(s.accounts), ['a7', 'a9', 'a1', 'a5', 'a4', 'a8', 'a3', 'a2']);
});
```

- [ ] **Step 2: Check the tests fail**

Run: `node --test tests/unit/accounts.test.js`
Expected: FAIL, because `accounts.js` doesn't export `compareAccounts`.

- [ ] **Step 3: Implement `compareAccounts`** in `src/accounts.js`, using `compareNames` and `cmp` from `src/order.js`. Update the file's opening comment to mention the order.

- [ ] **Step 4: Use it in both places**

- `rowsToState`: sort `rows.accounts` as it is assigned.
- `applyToState`: after the puts, sort `state.accounts` in place, only if `changes.put.accounts` has rows. Deleting can't disturb the order.
- Say in both doc comments that accounts are kept in `compareAccounts` order.

- [ ] **Step 5: Run the checks**

Run: `caffeinate -diu npm test && npm run types && npm run banned`
Expected: all pass. The 920 existing unit tests passed before this change. If one now fails because it finds an account by index, find that account by ID instead. Don't loosen any other assertion.

- [ ] **Step 6: Commit**

```bash
git add src/accounts.js src/db.js src/changes.js tests/unit
git commit -m "Accounts: keep them in order of kind, then name"
```

---

### Task 2: Check it in the browser, and update the main design

**Files:**
- Create: `tests/e2e/account-order.spec.js`
- Modify: `tests/e2e/statement-reminder.spec.js` (`expectReady`), `docs/superpowers/specs/2026-11-04-living-costs-design.md` (the "Months covered" bullet in the import section and the "Accounts" bullet in the screens section)

**Interfaces:**
- Consumes: `state.accounts` in `compareAccounts` order, from Task 1.
- Uses existing helpers: `seedApp` (`tests/e2e/seed.js`), and `openScreen`, `openSection`, `pickFiles`, `failSaves`, `trackCspViolations` and `expectNoAxeViolations` (`tests/e2e/helpers.js`).

- [ ] **Step 1: Write the browser tests**

Seed `emptyState()` with these accounts, all GBP. Give each one except the placeholder a batch covering 2026-01-01 to 2026-01-31, so Months covered has a table.

| ID | Kind | Name |
|---|---|---|
| `a5` | bank | Bank A current |
| `a4` | bank | bank B joint |
| `a3` | card | Card one |
| `a2` | savings | A savings |
| `a1` | placeholder | Another card |

```js
const ORDER = ['Bank A current', 'bank B joint', 'Card one', 'A savings', 'Another card'];
const MOVED = ['bank B joint', 'Card one', 'A savings', 'Bank A current', 'Another card'];
```

Names in Months covered are `getByRole('rowheader')` in the table `Months covered, 2026`. Names in Your accounts are the level 4 headings in `#screen`. As in the other specs, call `trackCspViolations` before each test and check for no violations after it.

1. `'Months covered and Your accounts list accounts by kind, then name'`: both show `ORDER`, and still do after `page.reload()`. `expectNoAxeViolations` passes on each.
2. `'changing a kind moves the account and keeps focus on its Kind menu'`: focus `Kind for Bank A current`, then `selectOption({ label: 'Savings' })`, as `categories.spec.js` does, because the menu a key press opens on macOS is outside the page. Your accounts shows `MOVED`, and that Kind menu is focused, has the value `savings` and is in the viewport (`toBeInViewport`). Months covered shows `MOVED` too.
3. `'a kind change that fails to save leaves the account where it was'`: call `failSaves(page)` before the same change. The menu goes back to `bank`, and the order is still `ORDER`.
4. `'the import picker lists the account that matches the file first'`: give `a2` a mapping whose `headerSignature` matches `bank-a-current.csv`. Use `accountA().mapping` from `tests/unit/pipeline.js`. After `pickFiles(page, ['bank-a-current.csv'])`, the labels in the `Which account is this?` group are:

```js
['A savings (matches these columns)', 'Bank A current', 'bank B joint', 'Card one', 'Another card (placeholder)', 'New account']
```

- [ ] **Step 2: Make the reminder test check the order**

In `expectReady`, replace the "In any order" comment and its loop with an assertion that the list items contain `names` in the order given: `await expect(items(page)).toContainText(names)`. Every caller must pass names bank first, then card.

- [ ] **Step 3: Run them, then prove they can fail**

Run: `caffeinate -diu npx playwright test account-order statement-reminder --workers=4`
Expected: PASS.

Task 1 is already in, so also check that the tests catch the original fault. Temporarily remove the sort in `rowsToState` and run `account-order` again: tests 1 and 4 must FAIL. Put the sort back, and check that `git diff src` is empty.

- [ ] **Step 4: Update the main design**

- Months covered: after "with accounts as rows and twelve equal month columns", say that accounts are in order of kind (bank, card, savings, then cards that aren't imported), then name.
- Accounts: say that accounts are in this same order wherever they are listed, and link to `2026-12-31-account-order-design.md`.
- In `2026-12-31-account-order-design.md`, change the status to "approved by the owner, 2026-12-31".

- [ ] **Step 5: Run every check**

Run: `caffeinate -diu sh -c "npm run banned && npm test && npm run types && npm run e2e -- --workers=4"`
Expected: banned patterns, unit tests, types and all browser tests pass. Report any failure as it is.

- [ ] **Step 6: Commit**

```bash
git add tests/e2e docs
git commit -m "Accounts: check the order in the browser, and describe it in the design"
```

---

## Finishing

Push `account-order` and open a pull request against `main`. The owner merges it. The description says that `DATA_VERSION` doesn't change, and lists any known issues left alone.
