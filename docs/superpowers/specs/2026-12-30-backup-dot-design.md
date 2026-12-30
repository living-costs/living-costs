# Backup button: a dot when changes aren't backed up

## Why

All data lives in one browser, and categorising takes real work, so losing it hurts. The owner wants the Backup button to be subtly highlighted when there is work that isn't in a backup, without nagging someone who is only browsing.

Success: the dot shows exactly when a backup would save something the last one didn't, and is quiet enough to ignore while working.

## What it does

The Backup nav button shows a small dot in its top-right corner while there are changes that aren't backed up:

```
Set up   [ Accounts | Backup˙]     changes not backed up
Set up   [ Accounts | Backup ]     everything backed up
```

- **On:** after any saved change to the user's data: importing or undoing an import, categories, buckets, rules, splits, transfer decisions, account changes, adding suggested categories, and Clear categorisation. One change is enough, and undoing it by hand doesn't turn the dot off.
- **Not a change:** browsing, dismissing Help or the suggested categories notice, adding the default categories on a first visit, and automatic upgrades.
- **Off:** after saving a backup, restoring one, or deleting all data. Cancelling the save dialog, or a failed save, leaves it on.
- **Nothing moves (the owner's requirement):** the dot sits over the button's existing padding and takes up no space, so no nav button changes size or position when it appears or goes. It doesn't touch the label, including at 320px, where the padding is smaller.
- **Look:** the existing blue accent, which has light and dark versions, and the contrasting colour while Backup is the current screen. At least 3:1 against the button in both themes. Yellow stays reserved for suggestions, where there is something to do.
- **Not the dot alone:** the button's accessible name becomes "Backup, changes not backed up". The Backup screen says "You've made changes since your last backup on 03/12/2026.", and its Save section has the dot too. With no backup yet, it still says "Not backed up yet."
- **Reloading** keeps the dot as it was.

## Non-goals

- Counts, thresholds, ages, tuning values, banners or pop-ups.
- Automatic or scheduled backups.
- Checking that a backup file still exists.

## Constraints

- A yes/no flag in the stored settings row. Like `lastBackupAt`, it belongs to this browser and is left out of backup files.
- `DATA_VERSION` goes from 3 to 4, following the checklist in `src/migrate.js`. The step changes nothing in the data. A missing flag means off, so existing data starts with no dot until the next change. Later upgrades keep the flag.
- `CLAUDE.md` gains an In scope line, "A dot on the Backup button while there are changes that aren't backed up", and the flag in its Settings model. The main design doc's Settings model and navigation section are updated to match.
- The PR description ends with the reminder to tag `data-v4`.

## Approaches

When to show it:

- **Thresholds:** 25 changes with no backup in the last 24 hours, or any change 7 days old. Quieter, but needs counting, dates and tuning values, and is harder to explain.
- **Any change:** simpler, with one clear meaning. Lit through most of a working session, so it has to look like a status and not a warning.

The owner picked **any change**, shown as a dot.

How to know, also approved by the owner:

- **A flag set in the store,** in the same write as the change. Covers every present and future feature in one place.
- **Each screen sets it.** Easy to forget in a later feature.
- **Work it out from existing data.** Not possible: categorisations and splits carry no dates.

## Left to the builder

- The flag's name, and how the store tells changes that count from those that don't. Touching any store other than settings is the natural test, with the first visit's default categories as the exception. Clear categorisation, restore and delete all replace everything, so each needs its own outcome above.
- A change saved while the save dialog is open isn't in the file, so the backup must not turn the dot off in that case.
- Unit tests: each on, off and not-a-change case, the flag's absence from backup files, and keeping it through an upgrade.
- Browser tests: every nav button's position and size is the same with and without the dot, at full width and 320px; the dot and accessible name after an import, after a reload, after a cancelled save and after a backup; the Backup screen's wording; and the existing accessibility checks in both themes and at 320px.
