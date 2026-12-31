# Category Order Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** List the Categories screen by name within each kind, and take the number keys from the order in `src/default-categories.js` for every user.

**Architecture:** Order is worked out when drawing, from the bundled file. Nothing stored changes.

**Tech Stack:** Browser ES modules, `node:test`, Playwright with axe. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-31-category-order-design.md`

## Global Constraints

- Stored positions, `DATA_VERSION` and backups don't change.
- Test data is made up.

## Review Focus

- A user who deleted one of the first ten: the next default takes the free key.
- A category whose default has gone from the file: it follows the defaults, and doesn't take the first key.
- A renamed default keeps its key.
- Renaming a category moves its row: focus stays on that row's Rename button.

### Task 1: Order by name and by file

**Files:**
- Modify: `src/categories.js`, `src/ui/categories.js`, `src/ui/categorise.js`, `tools/category-editor/index.html`, `src/default-categories.js` (comment only)
- Test: `tests/unit/categories.test.js`, `tests/e2e/categories.spec.js`, `tests/e2e/categorise.spec.js`, `tests/e2e/helpers.js`
- Docs: the main design

**Interfaces:**
- Produces: `orderedCategories(state: State, defaults: Default[]): Category[]`, and the test helper `withDefaults(page, list)`, which serves `list` as the defaults file.

- [x] **Step 1: Write the tests** the design lists, plus the Review Focus cases.
- [x] **Step 2: Run them** and see the new ones fail on order.
- [x] **Step 3: Implement.** Sort by index in `defaults`, then `position`; use `sortedCategories` on Categories.
- [x] **Step 4: Update** the editor's hint, the file's comment and the main design.
- [x] **Step 5: Run every check.** All pass.
- [x] **Step 6: Commit,** push and open a pull request.
