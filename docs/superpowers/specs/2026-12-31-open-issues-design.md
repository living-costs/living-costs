# Clearing the open issues: design

Status: approved by the owner, 2026-12-31. The #82 entry was changed after approval, while planning.

## Why

Issues #62 to #83 hold every known fault and gap in the app. This clears the list: each one is fixed, tested or tidied, in six pull requests. No new features. Every fix starts with a failing test.

## 1. Import (#64, #72, #81)

- **#64:** when an update of an account's columns ends with nothing to import, the message adds "The new columns weren't saved."
- **#72:** the Update columns form says when a saved column couldn't be kept: `The saved Type column, "Kind", isn't in this file.` or `… appears more than once in this file.` This covers every saved column, not only the two optional ones. The menus still show "None" or "Choose a column".
- **#81:** a browser test for a saved column that appears twice: the message, no Import anyway button, and the column left unchosen.

## 2. Opened categories and Transactions (#65 to #71, #78 to #80)

- **#65:** in forced colours, the Typical month bars get a border, and the "No statement" swatch is dotted. Other modes look the same as now.
- **#66:** Back, or leaving Typical month, forgets the opened category's list filters, as the view opened from Categories already does.
- **#67:** choosing a bucket in an opened category's Bucket menu redraws the view, so the By bucket buttons agree. Focus stays on the menu.
- **#68:** saving a split that takes a row out of the Category filter moves focus to a neighbouring row, or to the Category filter if there is none, as changing Counts as does.
- **#69:** a month with transactions but no statement shows "outside" and reads "outside statements". Part-covered months stay as they are.
- **#70:** an account with nothing out or in is labelled with its name alone.
- **#71:** an account's main direction is the one most of its non-zero months go in. The total decides a tie. The categorise card works out direction separately, in `src/progress.js`, so both use one shared function. Trade-off: one large charge with two or more months of small refunds now counts as mostly refunds.
- **#78 to #80:** the browser and unit tests those issues describe.

## 3. Buckets and names (#73 to #75)

- **#73:** the categorise card picks its examples by the text it shows, not the stored text.
- **#74:** a name counts as statement text when it is one of the bucket's keys, or is what one of its example texts normalises to. Names marked as typed are still shown as typed.
- **#75:** descriptions over 500 characters skip the repeated-name check and are shown in full. The limit goes in `src/tuning.js`.

## 4. Saving and errors (#62, #63, #77)

- **#62:** `store.apply` and `replaceAll` run one at a time. `apply` also accepts a function that builds the changes from the state when its turn comes. The settings-only saves (Help's dismissal and the last backup date) use that.
- **#63:** `showError` puts the message inside the open dialog when there is one, and otherwise in the page as now. This also covers the split transaction dialog, which has the same fault.
- **#77:** `DB_VERSION` becomes 2, and the upgrade deletes the three unused indexes. Data is untouched. Copies of the app from before this change can't open an upgraded database: they say a newer version saved it.

## 5. Tests and tidying (#82, #83)

- **#82:** a new test checks that every frozen backup's `skippedCheck` and `remindersOff` survive a restore, comparing with the backup file itself. `factsOf` stays as it is: the version 5 and 6 backups already hold both settings, so adding them there would mean editing frozen expected files.
- **#83:** rewrap the comment.

## 6. Foreign amounts (#76)

This follows pull request 3, because it relies on the #74 fix.

The normaliser removes a final amount when a tab comes before it: digits, a decimal point, up to three decimals, then up to three letters. It does this before collapsing spaces, while the tab is still there. Text without a tab gives the same key as now.

| Text | Key now | New key |
|---|---|---|
| `EXAMPLE SHOP<tab>12.50 US` | `EXAMPLE SHOP 12.50 US` | `EXAMPLE SHOP` |
| `EXAMPLE SHOP 12.50 US` | `EXAMPLE SHOP 12.50 US` | the same |
| `EXAMPLE SHOP<tab>LEEDS` | `EXAMPLE SHOP LEEDS` | the same |

An amount cut off before its decimal point stays in the key, because a bare number could be a branch number.

**Upgrade.** `DATA_VERSION` becomes 7, with the old normaliser frozen as `src/normalise-v1.js`. The existing rematch keeps every transaction in its bucket and gives the shared key to the bucket with the most transactions. New purchases go there, so they take that bucket's category. Buckets that are already split stay split until merged by hand.

**Names.** The rematch changes keys but not names, so `EXAMPLE SHOP 12.50 US` would stop matching its key and be shown in capitals, amount included. The rematch will therefore also update a name that is one of the bucket's old keys, unless it is marked as typed. Several old buckets may then show the same name, and can be merged.

### Approaches

1. **Only after a tab (chosen by the owner).** Narrow, and leaves other text alone.
2. **Any final decimal amount.** Covers more banks, but could merge descriptions that differ only by price.
3. **Close as not planned.** Each foreign purchase would still start its own bucket.

This departs from `2026-12-31-repeated-descriptions-design.md`, which left the normaliser alone. That document and the normaliser steps in `2026-11-04-living-costs-design.md` will be updated.

## Delivery

- Six pull requests, each saying "Closes #N" for its issues. The first carries this document. The sixth starts once the third is merged; the others don't depend on each other.
- Every check, including the full browser run, passes before each one is opened.
- The sixth ends with the `data-v7` tag reminder.
- No dependencies are added.
