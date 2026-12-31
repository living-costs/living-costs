# Known issues

Small problems found while closing issues #62 to #83 (pull requests #86 to #91, 31 December 2026) and left alone. None loses imported transactions. They aren't filed on GitHub.

## Saving and errors

- **Overlapping saves:** Clear categorisation or a restore, started while another change is still saving, can undo that change. `replaceAll` in `src/store.js` takes changes worked out before its turn to save.
- **"Nothing was saved" can be wrong:** this happens if a restore works but adding newer default categories fails, or if a backup file is written but recording its date fails.
- **Category menus:** after a failed change of a category's kind or budget type, the menu still shows the unsaved choice.
- **Errors in dialogs:** an unrelated error that arrives while a dialog is open is lost when the dialog closes or redraws.
- **Very short windows (about 400px high):** an error in the merge dialog can scroll the focused Cancel button out of view until the next key press.

## Buckets and rules

- **Merged buckets and suggestions:** an uncategorised merged bucket that loses only some of its keys in the version 7 upgrade can lose its category suggestion. Possible fix, in `suggestFor` in `src/suggest.js`: also match the name whenever it is statement text and not already in `keys`.
- **Older amount-rule buckets:** a bucket named before data version 6 can get a suggestion if its typed name is exactly its statement text. It only applies if accepted.
- **Identical amount rules:** two rules for the same shop and amount, differing only in the foreign part, become identical in the upgrade. Both are kept, but only the first takes new charges. Extras are flagged.
- **Descriptions with no words:** a long number followed by a tab and an amount now goes under "(no description)", which can group unrelated transactions.
- **"(No description)" names:** one can show in capitals if its bucket has no keys, for example `DD (NO DESCRIPTION)`.
- **Empty buckets:** a bucket with no transactions or examples left keeps the old amount in its key, so a later purchase may start a new bucket.

## Accessibility and import

- **"Showing X of Y":** screen readers may not announce it after a redraw that replaces the live region. Not confirmed with a screen reader.
- **Categorise progress bar:** it probably disappears in forced colours. Not confirmed.
- **Dropped-columns note:** it isn't repeated after going back from the Covered period step of an import.

## Test gaps

- The wiring of `accountLabel` has only a unit test, as the browser test data has one account.
- The "No files are left" ending of an import is untested.
- The frozen version 7 backup has no tabbed descriptions, because the shared test data has none. Unit and browser tests cover that upgrade instead. Add a tabbed row before the next data version.
- The version 1 upgrade test in `tests/e2e/upgrade.spec.js` follows the current `STORES` list, not a fixed copy of the version 1 list.
