# Add new default categories silently

## Why

When `src/default-categories.js` gains an entry, existing users see a banner, "New suggested categories: …", with Add and Dismiss. The owner finds it a nuisance. It protects little, because adding a category moves no transactions and it can be deleted.

Success: a new default category is simply there after an update, with nothing to answer.

## What it does

- **On load,** every default not yet in `offeredDefaultIds` is added after the user's last category and recorded there. Nothing is shown.
- **After restoring a backup,** the same happens straight away, so an older backup gains the newer defaults without a reload.
- **Never twice.** A default the user deletes stays deleted. One they dismissed from the old banner stays dismissed.
- **Same name:** a default whose name matches an existing category, ignoring case, is recorded but not added, as now. The user's category is untouched.
- **Backup dot:** adding defaults doesn't turn it on, as on a first visit. It isn't the user's work, and restoring an older backup adds them again.
- **The banner goes,** with its Add and Dismiss code. The notices area stays, for errors.

## Limits

- `offeredDefaultIds` keeps its name and meaning, so `DATA_VERSION` and backups don't change.
- Someone with their own equivalent under another name, such as "Pets" beside "Pet care", gets both and can delete one.
- No way to bring back a dismissed or deleted default. Nobody has asked for one.

## Approaches

1. **Add silently (chosen by the owner).** Nothing to answer. The cost is an occasional near-duplicate.
2. **Keep the banner.** It avoids near-duplicates, but interrupts every user for each new default, and Dismiss also turns off the merchant suggestions for that category for good.

## Building it

- `src/categories.js`: one function returns the changes that add pending defaults, or none when nothing is pending. `dismissDefaults` goes.
- `src/main.js` applies it on load, and `src/ui/backup.js` after a restore, both with `userChange: false`.
- Unit tests: added at the end and recorded; a deleted or dismissed one not added again; a name clash; nothing pending writes nothing.
- Browser tests: a new default is there after a reload, with no banner and no backup dot; deleting it then reloading keeps it deleted; restoring an older backup adds it. These replace the banner's tests.
- `CLAUDE.md`, the main design and the backup dot design say "added once, silently" in place of "offered once".
