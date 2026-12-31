# Faster GitHub Checks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A pull request's checks finish in about 60 to 80 seconds, run once per commit, and aren't repeated after a merge when the files are identical.

**Architecture:** Browser tests get their data from the unit tests' `fixtureState()`, written straight to IndexedDB, and run fully in parallel across four GitHub machines. A passing pull request uploads an artifact named after the git tree it tested. On `main`, a lookup job finds that artifact and skips the checks, or runs them all if it can't.

**Tech Stack:** Node 22 (`node:test`), Playwright, `@axe-core/playwright`, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-31-fast-checks-design.md`

## Global Constraints

- All 292 browser tests stay, with the same checks. Never loosen an assertion to make a test pass.
- No changes under `src/`, no new npm dependencies, and never run `npm install` or `npm ci` locally.
- The required checks stay named exactly `banned`, `unit`, `types` and `e2e`. The `main` ruleset isn't changed.
- Third-party actions are pinned by full commit SHA, with the release tag in a comment. Jobs get the least permissions they need.
- The deploy job never runs `npm`, and is the only job that can publish.
- Only made-up data in tests.
- Work in `.claude/worktrees/fast-checks` on branch `fast-checks`. Run browser tests as `caffeinate -diu npx playwright test --workers=4 …`.
- Another session may be using port 4173, and Playwright would silently reuse its server. Before a browser run, check that `lsof -ti :4173` prints nothing. If it prints something, stop and tell the owner.

## Review Focus

1. **Two merges close together:** the older run must not deploy over the newer one. (Task 5)
2. **A failed or cancelled browser machine:** `e2e` must fail. A skipped required check counts as passing on GitHub. (Task 5)
3. **`main` moved after the pull request's run:** the merged files differ, so everything runs again. (Tasks 4 and 6)
4. **GitHub's API is slow, down or returns something odd:** the checks run, and the lookup doesn't hang. (Task 4)
5. **A test that relied on an earlier test's leftovers:** it must pass alone and in any order. (Task 3)

## Files

| File | Responsibility |
|---|---|
| `tests/unit/helpers/fixture-state.js` | Builds states in Node: adds `importedState` |
| `tests/e2e/seed.js` (new) | Writes a built state into the browser |
| `tests/e2e/canonical.js` (new) | Makes two states comparable, whatever their ids |
| `tests/e2e/fixture-setup.spec.js` (new) | Proves the clicked-through state matches the built one |
| `tests/e2e/helpers.js` | `setupFixtureApp` uses the seed; the click-through version is renamed |
| `tools/passed-before.js` (new) | Looks up whether a tree has already passed |
| `.github/workflows/checks.yml` | Triggers, four machines, record, lookup, deploy |

---

### Task 1: Load built data into the browser

**Files:**
- Modify: `tests/unit/helpers/fixture-state.js`, `tests/e2e/helpers.js`
- Create: `tests/e2e/seed.js`, `tests/e2e/canonical.js`, `tests/e2e/fixture-setup.spec.js`

**Interfaces:**
- Produces, in `fixture-state.js`: `importedState(accounts: ('bankA'|'savings'|'card'|'bankB')[], { period }?: { period?: typeof wholeMonths }): Promise<State>`. Default categories plus those accounts' files, imported in the order given, with nothing categorised. Without `period`, each file covers its own dates. `fixtureState()` uses it with all four accounts and `wholeMonths`.
- Produces, in `seed.js`: `seedApp(page: Page, state: State, { helpDismissed }?: { helpDismissed?: boolean }): Promise<void>`. `helpDismissed` defaults to `false`. Ends on Help, or on Typical month when `helpDismissed` is true.
- Produces, in `canonical.js`: `canonical(rows: Record<StoreName, any[]>): Record<StoreName, any[]>`.
- Produces, in `helpers.js`: `clickThroughFixtureApp(page)`, the present `setupFixtureApp` body renamed. `setupFixtureApp(page)` keeps its name, signature and end state (Typical month).

- [ ] **Step 1: Write the failing test** in `fixture-setup.spec.js`

```js
test('clicking through the import gives the same data as fixtureState()', async ({ browser, baseURL }) => {
  const dump = async (setup) => {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    await setup(page);
    const rows = {};
    for (const name of STORE_NAMES) rows[name] = await readStore(page, name);
    await context.close();
    return canonical(rows);
  };
  const clicked = await dump(clickThroughFixtureApp);
  expect(clicked.transactions.length).toBeGreaterThan(0);
  expect(await dump(setupFixtureApp)).toEqual(clicked);
});
```

`STORE_NAMES` comes from `src/db.js`. Add a second test: changing one transaction's `amountMinor`, and separately one bucket's `categoryId`, in a copy of the rows makes `canonical` output differ.

- [ ] **Step 2: Run it and see it fail**

Run: `caffeinate -diu npx playwright test --workers=4 fixture-setup`
Expected: FAIL, `clickThroughFixtureApp` is not exported.

- [ ] **Step 3: Implement `canonical`**

Replace each generated id wherever it appears with a stable label: accounts by `name`, buckets by sorted `keys`, categories by `name`, batches by `fileName`, rules by `pattern` and `amountMinor`, `importId` by its batches' file names, transactions by relabelled `fingerprint`. Fingerprints start with `<accountId>|`, so relabel that prefix, including inside `transferPairs`. Drop only `importedAt` and the pair's `key` (derived from its fingerprints). Sort each store's rows by their JSON.

- [ ] **Step 4: Implement `importedState`, `seedApp` and the new `setupFixtureApp`**

`seedApp` goes to `./`, waits for the Help heading (the app has then created its database and default categories), replaces the contents of all nine stores with the state's rows in one transaction, and reloads. `overrides` and `transferPairs` are Maps in a State, so write their values. The settings row is `{ ...state.settings, unbackedChanges: true, helpDismissed }`, as real imports leave it. `setupFixtureApp` is `seedApp(page, await fixtureState(), { helpDismissed: true })`.

- [ ] **Step 5: Run the new test until it passes**

Run: `caffeinate -diu npx playwright test --workers=4 fixture-setup`
Expected: 2 passed. If a store differs, correct the built state to match what the app really saves. Don't drop more fields from `canonical`.

- [ ] **Step 6: Run everything**

Run: `npm test && caffeinate -diu npx playwright test --workers=4`
Expected: all pass, 294 browser tests.

- [ ] **Step 7: Commit** `Tests: load the fixture state straight into the browser`

---

### Task 2: Use built data in the files that import before every test

**Files:**
- Modify: `tests/e2e/buckets.spec.js`, `tests/e2e/categorise.spec.js`, `tests/e2e/suggestions.spec.js`, `tests/e2e/transactions.spec.js`, `tests/e2e/transfers.spec.js`

**Interfaces:**
- Consumes: `importedState`, `wholeMonths` and `seedApp` from Task 1.

`categorise.spec.js` isn't in the spec's list, but it imports a file before each of its 21 tests in the same way.

- [ ] **Step 1: Replace only the imports in each `beforeEach`**, keeping `trackCspViolations` before it and the screen it opens after it:

| File | State |
|---|---|
| `buckets`, `transactions` | `importedState(['bankA', 'card'])` |
| `categorise` | `importedState(['bankA'])` |
| `suggestions` | `importedState(['bankA', 'card', 'bankB'], { period: wholeMonths })` |
| `transfers` | `importedState(['bankA', 'savings', 'card', 'bankB'])` |

Imports inside test bodies stay as they are.

- [ ] **Step 2: Run the five files**

Run: `caffeinate -diu npx playwright test --workers=4 buckets.spec categorise suggestions transactions.spec transfers`
Expected: all pass, with no assertion changed. If one fails, find what the real import left behind that the seed doesn't, and fix the seed.

- [ ] **Step 3: Commit** `Tests: start five more files from built data`

---

### Task 3: Run the tests side by side

**Files:**
- Modify: `playwright.config.js`, `tests/e2e/a11y.spec.js`, `tests/e2e/category-view.spec.js`

**Interfaces:**
- Consumes: the fast `setupFixtureApp(page)` from Task 1.

- [ ] **Step 1: Set `fullyParallel: true`** in `playwright.config.js`, with a comment: files with `mode: 'serial'` still run in order on one worker.

- [ ] **Step 2: Give every `a11y.spec.js` test its own page**

Remove `mode: 'serial'`, `beforeAll`, `afterAll` and the shared `context` and `page`. Use a `beforeEach` with `trackCspViolations` then `setupFixtureApp`, and an `afterEach` that checks `window.__csp` is `[]`. `inBothThemes` takes the page as its first parameter. The last test, on the section tab's focus outline, already has a fresh page; put it outside the describe block that holds the `beforeEach`.

- [ ] **Step 3: Do the same in `category-view.spec.js`**

Several tests rely on the category the test before left open. Each now opens its own at the start:

| Tests | Start with |
|---|---|
| "Back to Typical month sits beside…", "the bucket lines add up…" | `open('Income', 'Salary')` |
| "Variable: a line…", "text the same as…", "Annual: no line…", "a pressed High month…", "month filter combines…", "splitting a transaction…", "moving a row…" | `open('Regular spending', 'Groceries')` |
| "Stopped lowers the figure…" | `open('Regular spending', 'Subscriptions')` |

Helpers that close over the shared `page` take it as a parameter. Closing steps that only tidied up for the next test may go. Keep any that contain an assertion.

- [ ] **Step 4: Show that no test depends on another**

Run: `caffeinate -diu npx playwright test --workers=4 --repeat-each=3 a11y category-view`
Expected: all pass. Then run one test alone from the middle of `category-view`: `npx playwright test category-view -g "month filter combines"`. Expected: 1 passed.

- [ ] **Step 5: Run the whole suite three times**

Run: `for i in 1 2 3; do caffeinate -diu npx playwright test --workers=4 || break; done`
Expected: 294 passed each time. Note the time taken, for the pull request.

- [ ] **Step 6: Commit** `Tests: run browser tests side by side`

---

### Task 4: Look up whether these files already passed

**Files:**
- Create: `tools/passed-before.js`
- Test: `tests/unit/passed-before.test.js`

**Interfaces:**
- Produces: `artifactName(tree: string): string`, which is `checks-passed-<tree>`.
- Produces: `passedBefore({ repo: string, repoId: number, tree: string, token: string, request?: typeof fetch }): Promise<boolean>`. Never throws.
- Run directly, it reads `GITHUB_REPOSITORY`, `GITHUB_REPOSITORY_ID`, `GH_TOKEN` and the tree from `git rev-parse HEAD^{tree}`. It appends `passed=true` or `passed=false` to the file named by `GITHUB_OUTPUT`, prints which and why, and exits 0.

- [ ] **Step 1: Write the failing tests**, with a fake `request` that answers both API calls

The good case is an unexpired artifact with the right name, whose `workflow_run` has `repository_id` and `head_repository_id` equal to `repoId`, from a run with `path: '.github/workflows/checks.yml'`, `event: 'pull_request'` and `conclusion: 'success'`. It returns `true`. Each of these returns `false`:

- no artifacts
- `expired: true`
- an artifact with a different name
- `head_repository_id` of another repository (a fork)
- a run from another workflow `path`
- a run with `event: 'push'`
- a run with `conclusion: 'failure'`, and one with `null`
- a 403 or 500 response
- `request` rejecting
- a body that isn't JSON, or has no `artifacts` list
- a tree that isn't 40 lowercase hex digits, without any request being made

One more: a bad artifact followed by a good one returns `true`. Another: every request gets an `AbortSignal`.

- [ ] **Step 2: Run them and see them fail**

Run: `node --test tests/unit/passed-before.test.js`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement it**

`GET /repos/{repo}/actions/artifacts?name=<artifactName>&per_page=100`, then `GET /repos/{repo}/actions/runs/{workflow_run.id}` for each candidate. Every request uses `AbortSignal.timeout(10_000)`. Detect a direct run as `tools/check-banned.js` does.

- [ ] **Step 4: Run them and see them pass**, then `npm test`

- [ ] **Step 5: Commit** `Tools: look up whether a tree has already passed the checks`

---

### Task 5: The workflow

**Files:**
- Modify: `.github/workflows/checks.yml`, `CLAUDE.md` (Hosting)
- Test: `tests/unit/workflow.test.js`

**Interfaces:**
- Consumes: `tools/passed-before.js` from Task 4.

- [ ] **Step 1: Write the failing tests**

There's no YAML parser to use, so read `checks.yml` as text and split it into jobs at two-space-indented keys. Assert that:

- `push` is limited to `branches: [main]`
- jobs named `banned`, `unit`, `types` and `e2e` exist
- `e2e` contains `always()` and `needs.browser.result`
- the concurrency group contains `checks-main`
- the `deploy` job has no `npm` or `npx`, and no other job contains `pages: write` or `id-token: write`
- every `uses:` is pinned to 40 hex digits

- [ ] **Step 2: Run them and see them fail**

Run: `node --test tests/unit/workflow.test.js`
Expected: FAIL on the trigger, `e2e` and concurrency assertions.

- [ ] **Step 3: Change the workflow**

```yaml
on:
  pull_request:
  push:
    branches: [main]

# A newer commit on a pull request replaces the older run. Runs on main queue, so an older
# merge can never deploy over a newer one.
concurrency:
  group: ${{ github.event_name == 'pull_request' && format('checks-pr-{0}', github.event.pull_request.number) || 'checks-main' }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}
```

| Job | `needs` | `if` | Does |
|---|---|---|---|
| `lookup` | – | `github.event_name == 'push'` | Checkout, setup-node, `node tools/passed-before.js`. Output `passed`. Permissions `contents: read`, `actions: read`. `timeout-minutes: 2` |
| `banned`, `unit`, `types` | `lookup` | `!cancelled() && needs.lookup.outputs.passed != 'true'` | As now |
| `browser` | `lookup` | the same | The present `e2e` steps and comments, with `matrix: { shard: [1, 2, 3, 4] }`, `fail-fast: false`, `timeout-minutes: 5`, and `npm run e2e -- --shard=${{ matrix.shard }}/4` |
| `e2e` | `lookup`, `browser` | `always() && needs.lookup.outputs.passed != 'true'` | One step: fails unless `needs.browser.result` is `success` |
| `record` | `banned`, `unit`, `types`, `e2e` | `github.event_name == 'pull_request'` | Checkout, write `git rev-parse HEAD^{tree}` to a file, upload it as `checks-passed-<tree>` |
| `deploy` | `lookup` and the four checks | below | As now |

`lookup` is skipped on pull requests, which costs no time and leaves `passed` empty. If it fails, `passed` is empty too, so the checks run.

```yaml
  # deploy
    if: >-
      !cancelled() && github.event_name == 'push' && github.ref == 'refs/heads/main' &&
      (needs.lookup.outputs.passed == 'true' ||
       (needs.banned.result == 'success' && needs.unit.result == 'success' &&
        needs.types.result == 'success' && needs.e2e.result == 'success'))
```

An `if` starting with `!` must be quoted or in `${{ }}` in YAML. Upload with `actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2`, `overwrite: true`, `retention-days: 30` and `if-no-files-found: error`. The checkout on a pull request is the merge of the branch into `main`, so its tree is what `main` will hold if nothing else merges first. Say so in a comment. Update the file's header comment.

- [ ] **Step 4: Run the tests and see them pass**

Run: `node --test tests/unit/workflow.test.js && npm test`

- [ ] **Step 5: Add to `CLAUDE.md`'s Hosting section**, after the deploy job's line:

> - A merge may deploy without running the checks again, only when a pull request run in this repository has already passed them on identical files (the same git tree). Otherwise every check runs first.

- [ ] **Step 6: Commit** `Checks: run once per change, on four machines`

---

### Task 6: Prove it on GitHub

- [ ] **Step 1: Run every check locally**

Run: `caffeinate -diu npm run check`
Expected: all pass.

- [ ] **Step 2: Push the branch and open a pull request**

The description gives the before and after times, says what gets worse (from the spec), and lists the differences from the spec: `categorise.spec.js` was added, and runs on `main` queue, so if several merges wait at once only the newest waiting one runs. It notes one new GitHub-owned action, `actions/upload-artifact`.

- [ ] **Step 3: Check the pull request's run**

Expected: one run for the commit, all four required checks reported, an artifact named `checks-passed-<tree>`, and a total of about 60 to 80 seconds. If it's slower than 90 seconds, find the slowest machine and test before changing the number of machines.

- [ ] **Step 4: Check that a failure blocks merging**

Push a commit with one deliberately failing browser test. Expected: `e2e` fails, and there's no artifact for that tree. Revert it with a new commit, and check the run passes.

- [ ] **Step 5: Hand over for merging.** The owner merges.

- [ ] **Step 6: After the merge, check the run on `main`**

Expected, if nothing else merged first: `lookup` prints a match, the checks are skipped, and the site deploys in about 30 seconds. If `main` had moved, every check runs and then it deploys. Report which happened.
