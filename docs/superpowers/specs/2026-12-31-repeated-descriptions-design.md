# Leave out a description's repeated name

## Why

Some statements put the merchant's name in a description twice: once in a fixed-width column, then again with the town. The second copy tells the user nothing, and it makes lists and bucket names hard to read. Ordinary case made it no better, because the repeat is in the bank's text.

Success: a repeated name is shown once, and every other description looks as it does now.

## What it does

Invented examples (`⇥` is a tab):

| Statement text | Shown as |
|---|---|
| `EXAMPLE BAKERY        Example Bakery, Leeds` | EXAMPLE BAKERY, Leeds |
| `SAMPLE CAFE           Sample Cafe, Ghent⇥4.` | SAMPLE CAFE, Ghent |
| `EXAMPLEONLINEBOOKSHOPS⇥Exampleonlinebookshop` | EXAMPLEONLINEBOOKSHOPS |
| `BORA BORA` | BORA BORA |

These are the descriptions before ordinary case. A description that says no more than its bucket's name is still shown as the name is: "Example Bakery, Leeds".

**The rule.** Split the text in two at a space or tab, with the second part starting after character `repeatedNameColumn` (22, in `src/tuning.js`). Ignoring capitals and spacing:

- If the second part starts with the whole first part, ending at the end of a word, show the first part, then whatever follows the repeat, up to any tab. Text after that tab is a cut-off foreign amount.
- If the second part is only the start of the first part (a cut-off copy) and at least half its length, show the first part alone. The length check stops a stray last letter, as in `TRANSFER TO SAMPLE SAVINGS T`, being taken for a copy.
- Otherwise, show the text unchanged.

A comma or space left at the end is removed. The first part keeps the bank's capitals. If the result isn't in the stored text, because the two copies are spaced differently, the text is shown unchanged, so that searching for what is shown always finds it.

**Bucket names** follow the same rule. A stored name has lost its original spacing, so the shown name comes from one of the bucket's example texts that normalises to that name: apply the rule to the example, normalise the result, then use ordinary case. With no such example, the name is shown as now. A name the user typed is never changed.

**Where:** every list of transactions, the Categorise examples, Transfers, the split dialog, the Counts as control's accessible name, and everywhere a bucket is named.

**Where not:** the import preview and "Check possible duplicates" keep the bank's exact text, because there the user is checking the file itself. (Claude's call.)

## Limits

- **Display only.** (Replaced in part by section 6 of `2026-12-31-open-issues-design.md`: the normaliser now leaves out a final foreign amount after a tab, with a data upgrade to version 7. Leaving out a repeated name is still display only.) Stored text and names, search, sorting, bucket matching, suggestions and backups don't change. `DATA_VERSION` stays the same.
- **No bank detection or per-bank settings.** Other users may bring other formats. Text that doesn't fit the rule is shown as it is today.
- A town cut short by the bank stays cut short.
- Two buckets can show the same name, when their stored names differ only in a cut-off amount. They can be merged by hand, as now.

## Approaches

1. **Display only (chosen by the owner).** It fixes what the user sees and is easy to undo. Buckets split by a cut-off amount stay split.
2. **Change the normaliser too.** New imports would group a little better, but it needs a data upgrade and rematch, and builds one provider's format into stored data. Left as a possible later task.
3. **Go back to the bank's exact text.** The repeat is in that text, so this wouldn't remove it.

## Building it

- The rule is one pure function in `src/bucket-name.js`, used by `shownName` and `shownText`. Screens that print `rawText` directly change to `shownText`.
- This also fixes a known issue from PR #50: the split dialog showing the bank's capitals when the text is its bucket's name.
- Update the bucket names paragraph in `2026-11-04-living-costs-design.md`, which says other statement text stays exactly as the bank wrote it.

## Testing

Unit tests first, with invented merchants: padded, tab and single-space separators, a cut-off copy, a cut-off amount, a comma inside the name, a name containing long digits, an early repeat such as "Bora Bora", no repeat, a typed bucket name, and a bucket with no matching example. A browser test imports an invented statement in this shape and checks Transactions, Buckets, Categorise and the split dialog, and that searching for the text as shown finds the row.
