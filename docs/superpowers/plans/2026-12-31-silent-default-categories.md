# Silent Default Categories Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add new default categories to existing users' lists silently, and remove the banner that offered them.

**Architecture:** `seedDefaults` grows from "first run only" to "every default not yet recorded in `offeredDefaultIds`". It already runs on every load, before the first draw, with `userChange: false`. Restore applies it too.

**Tech Stack:** Browser ES modules, `node:test`, Playwright with axe. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-31-silent-default-categories-design.md`

## Global Constraints

- `DATA_VERSION`, `offeredDefaultIds` and the backup format don't change.
- Adding defaults never turns the backup dot on, and shows nothing.
- Test data is made up.

## Review Focus

- The write fails on load for someone with existing data: the app still opens, with the usual saving error, and tries again next time. A failed first visit still says the app could not start, because the settings row must exist.
- A backup already holding every default: restoring it adds nothing.
- A default whose name the user already has: theirs is untouched, and it isn't tried again.
- A deleted default stays deleted after a reload.

### Task 1: Add defaults silently and remove the banner

**Files:**
- Modify: `src/categories.js`, `src/main.js`, `src/ui/backup.js`
- Test: `tests/unit/categories.test.js`, `tests/e2e/categories.spec.js`, `tests/e2e/backup-dot.spec.js`, `tests/e2e/backup.spec.js`
- Docs: `CLAUDE.md`, the main, backup dot and savings designs

**Interfaces:**
- Produces: `seedDefaults(defaults: Default[], state: State): Changes`, giving `{}` when nothing is pending, except on a first run, which always writes the settings row. `pendingDefaults` stays. `acceptDefaults` and `dismissDefaults` go.

- [x] **Step 1: Unit tests.** A later default is added at position `n`, with its `defaultId`, and recorded; several keep file order; a name clash (`GIFTS`) is recorded and not added; a recorded default with no category isn't added; nothing pending gives `{}`.
- [x] **Step 2: Browser tests,** replacing the banner's three and the dot's two. After `withExtraDefaults` and a reload: Pets is listed, `#notices` is empty and `unbackedChanges` is undefined; deleting Pets then reloading keeps it deleted. A restored backup lacking Pets gains it, with no dot. With `IDBObjectStore.prototype.put` throwing for `categories`, the app opens and shows the saving error, and a reload without the fault adds Pets.
- [x] **Step 3: Run both** and see the new tests fail because the banner shows and nothing is added.
- [x] **Step 4: Implement** `seedDefaults`; delete the banner code from `main.js`, and in `seed` rethrow only on a first run, else `showError`; apply `seedDefaults` after `replaceAll` in `restore`, with `userChange: false`.
- [x] **Step 5: Update the docs** to say new entries are added once, silently.
- [x] **Step 6: Run** `caffeinate -diu npm run check`. Everything passes.
- [x] **Step 7: Commit,** push the branch and open a pull request.
