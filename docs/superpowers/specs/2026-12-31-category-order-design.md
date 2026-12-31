# Category order: by name on Categories, number keys from the editor

## Why

The owner sets the order of the default categories in the Categories Editor (`npm run categories`), which already shows the key each of the first ten gets. But each browser copies that order once, on its first visit, so later changes never reach existing users. The Categories screen also shows the copied order, which puts later defaults last in their kind.

Success: the owner's order sets everyone's number keys, and a category is easy to find by name on the Categories screen.

## What it does

- **Categories screen:** by name within each kind, ignoring case and accents, as dropdowns are.
- **Number keys on Categorise:** the first ten categories in the order of `src/default-categories.js`, worked out each time the card is drawn. A new order reaches everyone on their next load.
- **Deleted defaults:** if the user has deleted one of the first ten, the next one moves up, as before.
- **Other categories:** the user's own, and defaults no longer in the file, come after every default in the file, in the order they were added.
- **Renamed or retyped defaults** keep their place, because they are matched by `defaultId`.
- **Editor:** its hint says the order sets the number keys for everyone.

## Limits

- Changing the first ten changes keys people may have learned.
- Below the first ten, the order only decides which category moves up when one is missing.
- Stored positions, `DATA_VERSION` and backups don't change.

## Approaches

1. **Work out the order from the file when drawing (chosen by the owner).** Nothing stored changes.
2. **Rewrite each browser's stored positions when the file changes.** The same result, with extra writes and a way to detect changes.
3. **A key setting on each default.** Allows gaps and any key, but needs new editor controls and clash checks.

## Building it

- `orderedCategories(state, defaults)` in `src/categories.js` sorts by place in `defaults`, then by `position`. Only Categorise uses it. The Categories screen uses `sortedCategories`.
- Unit tests: file order wins over position; own and removed ones follow by position; a deleted default closes the gap; state is unchanged.
- Browser tests: Categories is by name within each kind, including after adding and renaming; after the file's order changes, an existing user's keys follow it, and pressing 1 assigns the new first category.
- The main design's Categorise, Categories and defaults sections are updated.
