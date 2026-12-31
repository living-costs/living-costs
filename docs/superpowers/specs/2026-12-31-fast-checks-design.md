# Faster GitHub checks

## Why

The checks take three to five minutes and run three times for each change: twice on the pull request and again after merging. The owner wants them to be very quick, and not repeated.

Success: a pull request's checks finish in about 60 to 80 seconds, each commit is checked once, and an ordinary merge is live in about 30 seconds.

## What takes the time (31 December 2026)

- The browser tests take 3 to 4.5 minutes for 292 tests. `banned`, `unit` and `types` take about 10 seconds each.
- 22 calls to `setupFixtureApp` each import every fixture file through the screens. Four other files import two to six files by hand before every test.
- Each test file is tied to one worker. In the last `main` run, `upgrade.spec.js` ran alone for the final 40 seconds. `a11y.spec.js` takes over 70 seconds in order on one page, so extra machines alone can't get below that.
- `on: push` and `on: pull_request` both run for each commit on an open pull request.

## What changes

### Test setup

- A new helper builds the state in Node, writes it to IndexedDB and reloads. It uses the `fixtureState()` the unit tests already have, so there is no snapshot file to maintain.
- `setupFixtureApp` uses it. The files that import before every test (`buckets`, `suggestions`, `transactions`, `transfers`) use the same helper with only the accounts they need, and nothing categorised.
- The present click-through version stays, used by one test. That test compares every store with the built state, ignoring generated ids and timestamps, so the two can't drift apart.
- Tests about importing, and tests that check the import's own effects, keep using the screens.

### Running side by side

- Playwright's `fullyParallel` is turned on, so single tests are spread across workers and machines.
- Slow files that share one page in order (`a11y`, `category-view`) give each test its own page. Quick ones stay as they are: Playwright keeps a serial file together.

### Workflow

- Triggers: `pull_request`, and `push` to `main` only. A newer commit on a pull request cancels the older run. Runs on `main` are never cancelled.
- The browser tests run on four machines with four workers each. A final job named `e2e` passes only if all four do. The four required checks keep their names, so the `main` ruleset doesn't change.
- When every check passes on a pull request, the run records the git tree hash of the files it tested.
- On `main`, a first job looks for a record matching the merged files. If there is one, the checks are skipped and the site deploys. If there is none, or the lookup fails, everything runs before deploying.
- Only records from this workflow, in this repository and not a fork, count.
- The lookup job gets read access to Actions. Only the deploy job can publish, and it still never runs `npm`.

## Non-goals

- Removing, merging or loosening tests. All 292 stay, with the same checks, plus the comparison test.
- Changes to the app, new dependencies, paid runners or changes to the `main` ruleset.
- Running only the tests a change seems to affect.

## What gets worse

- A branch with no pull request gets no checks on GitHub. `npm run check` still covers it locally.
- Most tests no longer import through the screens on the way to what they check. The import tests and the comparison test cover that path.

## Approaches

- **A. Built data, plus four machines (chosen by the owner).** About 60 to 80 seconds. Changes the setup in about 15 test files, and speeds up local runs too.
- **B. More machines only.** About 100 seconds. Leaves the tests alone, but the slowest file sets the limit.
- **C. Fewer browser tests.** Possibly under a minute, but it means rewriting many tests and could lose coverage without anyone noticing.

After merging, the owner chose to skip the checks when the same files have already passed, rather than always run them again.

## Left to the builder

- How the pass is recorded, such as a named artifact, and how long it is kept.
- The number of machines, if measurements point to something other than four.
- Which other shared-page files are worth splitting up.

## Checking it works

- The comparison test fails when the built state is changed on purpose.
- The full suite passes locally several times in a row with `fullyParallel`, to catch tests that depend on each other.
- On the pull request: one run for each commit, all four required checks reported, and the timings written in the description.
- The lookup is tested for a match, no match, a record from a fork and a failed request.
- The skip after merging can only be seen for real on the first merge, so the owner or Claude checks that run.

`CLAUDE.md`'s Hosting section gains a line saying that a deploy may rely on a pull request's checks when the files are identical.
