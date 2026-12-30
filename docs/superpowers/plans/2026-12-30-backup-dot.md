# Backup Dot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A small dot on the Backup nav button while there are saved changes that aren't in a backup.

**Architecture:** A yes/no flag, `unbackedChanges`, in the stored settings row. `store.apply` sets it in the same write as any change that touches more than settings. Saving a backup, restoring and deleting all data clear it. The nav and the Backup screen only read it. `DATA_VERSION` goes to 4.

**Tech Stack:** Plain ES modules with JSDoc types, IndexedDB, `node:test`, Playwright with axe. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-30-backup-dot-design.md`

## Global Constraints

- No network code, runtime dependencies, URLs or HTML-string APIs. Build DOM with `h()`.
- Never run `npm install` or `npm ci`.
- Test data is made up. Nothing from `fixtures/` goes in code, tests, docs or commits.
- The flag never appears in a backup file. A missing flag means off.
- Exact copy: accessible name `Backup, changes not backed up`; Backup screen `Last backup: 03/12/2026. You've made changes since then.`; with no backup yet, still `Not backed up yet.`
- No nav button changes size or position when the dot appears or goes.
- Yellow stays reserved for suggestions. The dot is at least 3:1 against the button in both themes.
- No counts, thresholds or `src/tuning.js` values.
- Work only in this worktree. End commit messages with the session's `Co-Authored-By` line.

## Review Focus

- A change saved while the save dialog is open isn't in the file, so the dot must stay on (Task 2). Budget type on Categories saves without waiting for the backup, so this can really happen.
- A first visit, and dismissing Help or the suggested categories notice, must leave the dot off (Task 2).
- An older-version upgrade must keep a dot that was on, and must read a malformed stored flag as off (Tasks 1 and 2).
- Undoing an import only deletes and rewrites rows, and must still turn the dot on (Tasks 1 and 2).
- When Backup is the current screen the button turns solid blue, so the dot must change colour to stay visible (Task 3).

---

### Task 1: The flag, and data version 4

**Files:**
- Create: `src/unbacked.js`, `tests/unit/unbacked.test.js`, `tests/fixtures/backups/v4.json`, `tests/fixtures/backups/v4.expected.json` (both generated)
- Modify: `src/types.js:21`, `src/version.js`, `src/migrate.js` (`STEPS`), `src/backup.js` (`restoreChanges`), `src/clear.js`
- Test: also `tests/unit/{backup,clear,migrate,versions}.test.js`, and the pinned `schemaVersion: 3` in `tests/e2e/{backup,upgrade,shell-nav}.spec.js`

**Interfaces:**
- Produces: `Settings.unbackedChanges?: boolean`.
- Produces: `markUnbacked(state: State, changes: Changes): Changes` in `src/unbacked.js`. Pure: it mutates neither argument.
- Produces: `restoreChanges(data, current, { keepLastBackup: true })` also keeps `unbackedChanges: true`. Without the option, neither is kept.

- [ ] **Step 1: Write the failing tests**

`tests/unit/unbacked.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markUnbacked } from '../../src/unbacked.js';
import { emptyState } from '../../src/changes.js';

const category = { id: 'c', name: 'Pets', kind: 'spend', budgetType: 'variable', position: 0 };

test('a put or a delete outside settings adds a flagged settings row', () => {
  const s = emptyState();
  s.settings.lastBackupAt = '2026-12-03T09:00:00.000Z';
  const flagged = [{ ...s.settings, unbackedChanges: true }];
  assert.deepEqual(markUnbacked(s, { put: { categories: [category] } }), { put: { categories: [category], settings: flagged } });
  assert.deepEqual(markUnbacked(s, { del: { batches: ['b'] } }), { put: { settings: flagged }, del: { batches: ['b'] } });
  assert.equal('unbackedChanges' in s.settings, false); // never mutates
});

test('a settings row in the same changes is kept and flagged', () => {
  const s = emptyState();
  const row = { ...s.settings, offeredDefaultIds: ['pets'] };
  assert.deepEqual(markUnbacked(s, { put: { categories: [category], settings: [row] } }).put?.settings,
    [{ ...row, unbackedChanges: true }]);
});

test('settings alone, empty lists and no changes are returned as given', () => {
  const s = emptyState();
  for (const changes of [{}, { put: { settings: [s.settings] } }, { put: { categories: [] }, del: { rules: [] } }]) {
    assert.equal(markUnbacked(s, changes), changes);
  }
});

test('nothing is added when the flag is already on', () => {
  const s = emptyState();
  s.settings.unbackedChanges = true;
  const changes = { put: { categories: [category] } };
  assert.equal(markUnbacked(s, changes), changes);
});
```

Add to existing files:
- `backup.test.js`: `restoreChanges` with `current.unbackedChanges: true` has no `unbackedChanges` key by default, and `true` with `keepLastBackup: true`. With the option and no flag, the key is absent. In the two tests asserting `doesNotMatch(JSON.stringify(b), /helpDismissed|lastBackupAt/)`, set the flag to true where the test sets settings, and add `unbackedChanges` to both patterns.
- `clear.test.js`: `clearDecisions(s).put.settings` deep-equals `[{ ...s.settings, unbackedChanges: true }]`. Update any assertion there that settings are unchanged.
- `migrate.test.js`: `STEPS[2].to` is 4. Its `run({ categories: 'x', a: 1 })` returns an equal but different object, and `run({})` returns `{}`.

- [ ] **Step 2: Run the tests to check they fail**

Run: `npm test`
Expected: FAIL. `src/unbacked.js` can't be found, `STEPS[2]` is undefined, and the new backup and clear assertions fail.

- [ ] **Step 3: Implement**

- `src/types.js`: add `unbackedChanges?:boolean` to `Settings`.
- `src/unbacked.js`: `markUnbacked`. The settings row it flags is the one in `changes.put.settings` if there is one, otherwise `state.settings`. If that row is already flagged, return `changes` itself.
- `src/backup.js` `restoreChanges`: under `keepLastBackup`, copy the flag only when `current.unbackedChanges === true`. Update its doc comment.
- `src/clear.js`: put the settings row flagged. Say why in the doc comment: the store's `replaceAll` writes exactly what it is given.
- `src/version.js`: `DATA_VERSION = 4`.
- `src/migrate.js`: a `to: 4` step whose `run` returns `{ ...doc }`, commented: settings gained `unbackedChanges`, which isn't in backups, so nothing changes here.

- [ ] **Step 4: Update the version pins**

- Change expected results from 3 to 4 in `backup.test.js` (`DATA_VERSION`, upgraded `schemaVersion` and the `base()` helper), `backup.spec.js`, `upgrade.spec.js` and `shell-nav.spec.js`. The "newer schema version is refused" unit test uses 5 instead of 4.
- `versions.test.js`: set `PINNED.dataVersion` to 4. The hash must stay `d86cbb0e…`. If it differs, stop: something changed the normaliser or fingerprints.

- [ ] **Step 5: Freeze the version 4 backup**

Run once: `node tests/fixtures/backups/make.js`
Expected: `Wrote …/v4.json` and `Wrote …/v4.expected.json`. Then `cmp tests/fixtures/backups/v3.expected.json tests/fixtures/backups/v4.expected.json` prints nothing. Leave the v2 and v3 files alone.

- [ ] **Step 6: Run the checks**

Run: `npm test && npm run types && npm run banned`
Expected: all pass.

- [ ] **Step 7: Commit**

```bash
git add src tests
git commit -m "Data version 4: a flag for changes that aren't backed up"
```

---

### Task 2: Set and clear the flag

**Files:**
- Modify: `src/store.js` (`Store` typedef, `thisBrowser`, `makeStore`), `src/main.js` (`seed`), `src/ui/backup.js` (`save`)
- Create: `tests/e2e/backup-dot.spec.js`
- Test: also `tests/e2e/backup.spec.js`, `tests/e2e/upgrade.spec.js`

**Interfaces:**
- Consumes: `markUnbacked(state, changes)`, `Settings.unbackedChanges`.
- Produces: `store.apply(changes: Changes, options?: { userChange?: boolean }): Promise<void>`. `userChange` defaults to true. False writes the changes as given.
- Produces: `store.userChanges: number`, in memory only, starting at 0. It goes up by one after each successful `apply` that isn't `userChange: false` and touches a store other than settings.

- [ ] **Step 1: Write the failing browser tests**

In `tests/e2e/backup-dot.spec.js`, using the existing helpers. `flag(page)` reads `(await readStore(page, 'settings'))[0].unbackedChanges`, and tests wait with `expect.poll`. The no-picker init script is the one in `backup.spec.js`.

| Test name | Steps and assertions |
|---|---|
| `browsing and dismissing never count as changes` | Fresh page: flag `undefined`. Click Got it, then open every screen: still `undefined`. |
| `the suggested categories notice: Dismiss doesn't count, Add does` | Add a made-up default with the route override from `withExtraDefaults` in `categories.spec.js`; move that function to `helpers.js` and import it in both specs. Reload and Dismiss: `undefined`. In a second fresh context, Add: `true`. |
| `importing, backing up and undoing an import` | Import `card.csv` with `FIXTURE_ACCOUNTS.card`: `true`. Reload: `true`. Save a backup: `false`, and the downloaded JSON doesn't contain `unbackedChanges`. Undo the import, accepting any dialog: `true`. |
| `a cancelled save keeps the flag` | Picker mock throws `AbortError`. Change Insurance to Variable on Categories, click Save backup: still `true`, `lastBackupAt` undefined. |
| `a change made while the save dialog is open keeps the flag` | Picker mock waits on a promise the test resolves. With the flag off, click Save backup, open Categories, change `Budget type for Insurance` to Variable, and wait until it is in IndexedDB. Resolve the picker. Wait for `lastBackupAt` to be set: flag `true`. |
| `restore and delete all clear the flag` | Change Insurance, then restore `tests/fixtures/backups/v4.json`: `undefined`. Change Insurance again, then Delete loaded data: `undefined`. |

In existing specs:
- `backup.spec.js`, "clear categorisation: accepting": settings are now `[{ ...before.settings[0], unbackedChanges: true }]`, checked apart from the categories and batches loop.
- `upgrade.spec.js`, "version 1 data upgrades silently": patch in `unbackedChanges: true` and expect it kept. Add a case: version 3 data with `unbackedChanges: 'yes'` loads normally, with the key absent.

- [ ] **Step 2: Run them to check they fail**

Run: `npx --no-install playwright test backup-dot backup.spec upgrade categories.spec`
Expected: FAIL where a flag of `true` or `false` is expected. The existing Categories tests still pass.

- [ ] **Step 3: Implement**

- `store.apply`: unless `userChange` is false, write, apply and notify `markUnbacked(state, changes)` in place of `changes`. Raise `userChanges` after the write and before `notify`. `replaceAll` still writes exactly what it is given.
- `thisBrowser`: set the flag only when the stored value is exactly `true`.
- `seed` in `main.js`: pass `{ userChange: false }`.
- `save` in `ui/backup.js`: read `app.store.userChanges` before building the backup text. In the final settings write, set `unbackedChanges` to whether the count has moved since. A cancelled or failed save already returns or throws before that write.

- [ ] **Step 4: Run the checks**

Run: `npm test && npm run types && npm run banned && npx --no-install playwright test backup-dot backup.spec upgrade categories.spec shell-nav`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src tests
git commit -m "Track whether changes since the last backup are saved in one"
```

---

### Task 3: Show the dot

**Files:**
- Modify: `src/ui/nav.js` (`updateNav` and the header comment), `src/ui/backup.js` (`render`), `styles.css` (after `.nav-row .count`), `CLAUDE.md`, `docs/superpowers/specs/2026-11-04-living-costs-design.md`
- Test: `tests/e2e/backup-dot.spec.js`

**Interfaces:**
- Consumes: `state.settings.unbackedChanges`, and `extra(root, 'backup').button` in `nav.js`.
- Produces: class `unbacked` on the Backup nav button while the flag is on.

- [ ] **Step 1: Write the failing tests**

Add to `backup-dot.spec.js`:

- `the dot is shown and named`: after changing Insurance to Variable, the Backup nav button has class `unbacked` and accessible name `Backup, changes not backed up`, and keeps both after a reload. The Backup screen says `Not backed up yet.` After saving, the class is gone, the accessible name is `Backup` and the screen says exactly `Last backup: ${shown}`. After another change, the screen says exactly `Last backup: ${shown}. You've made changes since then.`
- `the dot never moves a nav button`: at 1280×720 and 320×640, on Help and then on Backup, collect `boundingBox()` for every nav button with the flag off. Turn it on with `patchSettings(page, { unbackedChanges: true })`, reload, return to the same screen and collect again. The arrays are deeply equal, and `document.documentElement.scrollWidth` is at most 320 at the narrow size.
- `the dot stands out in both themes`: with the flag on, in light and dark (`page.emulateMedia`), on Help and on Backup, read `getComputedStyle(button, '::after').backgroundColor` and the button's own `backgroundColor`. Their WCAG contrast ratio is at least 3. Run `expectNoAxeViolations` in each case.

- [ ] **Step 2: Run them to check they fail**

Run: `npx --no-install playwright test backup-dot`
Expected: the first and third new tests FAIL with no `unbacked` class and no `::after` colour. The second passes already and guards the next step.

- [ ] **Step 3: Implement**

- `updateNav`: toggle `unbacked` on the Backup button, and set or remove its `aria-label`. Add nothing to its `.nav-extra` slot.
- `styles.css`: `.nav-row button` is already `position: relative`. `currentColor` is the accent normally and its contrast colour on the current screen, so one rule covers every case:

```css
/* Changes not backed up: a dot in the corner, over the padding, so no button moves or resizes. */
.nav-row button.unbacked::after {
  content: "";
  position: absolute;
  top: 3px;
  right: 3px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
```

- `render` in `ui/backup.js`: add the exact copy to `#backup-last` when there is a last backup and the flag is on.

- [ ] **Step 4: Update the docs**

- `CLAUDE.md`: add to In scope, after "Plain JSON backup and restore": `- A dot on the Backup button while there are changes that aren't backed up`. Add `unbackedChanges?` after `lastBackupAt?` in the Settings model.
- Main design doc: the same Settings change. In the Screens navigation paragraph, after the Transfers sentence: "While there are changes that aren't backed up, the Backup button has a small dot in its corner, read as "Backup, changes not backed up". It takes up no space, so no button moves. See `2026-12-30-backup-dot-design.md`."

- [ ] **Step 5: Look at it**

With the flag on, take screenshots of the header in light and dark, on Help and on Backup, at 1280px and 320px. Save them in the session's scratchpad and open them. The dot is clear of the "p" in every one. If not, move the dot, not the label.

- [ ] **Step 6: Run everything**

Run: `npm run check`
Expected: all pass.

- [ ] **Step 7: Commit**

```bash
git add src tests styles.css CLAUDE.md docs
git commit -m "Backup button: a dot while changes aren't backed up"
```

---

## Pull request

When the owner asks for one, list the `CLAUDE.md` changes in the description, and end it with this line, followed by the session's attribution line:

"After merging, tag the merge commit: `git tag data-v4 <merge-sha> && git push origin data-v4`".
