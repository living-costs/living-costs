# Account order: design

Status: approved by the owner, 2026-12-31.

## Why

Accounts are listed in an arbitrary order. IndexedDB returns them by ID, and IDs are random. A new account appears last, then jumps elsewhere on the next load. In Months covered, cards marked "Not itemised" are scattered among the accounts that have statements, which makes the table hard to scan.

## What changes

Accounts are always in this order:

1. Bank
2. Card
3. Savings
4. Cards that aren't imported (`placeholder`), shown as "Not itemised" in Months covered

Within each kind, accounts are in name order, using `compareNames` (case and accents ignored). Equal names fall back to ID, so the order is fixed.

The order applies wherever accounts are listed: Months covered, Your accounts, the import account picker, statement reminders, the cards list on Transfers, and the account breakdowns on Typical month and Categories.

- **Import picker:** accounts that match the file's format still come first. The new order applies within each group.
- **Changing an account's kind** in Your accounts moves its row straight away. Keyboard focus stays on its Kind menu.

## Approaches

1. **Keep `state.accounts` sorted (chosen by the owner).** One comparison function, used when rows are loaded (`rowsToState` in `src/db.js`) and when changes that touch accounts are applied (`applyToState` in `src/changes.js`). Every screen already follows this order, so none needs editing. Backup files list accounts in this order too, which makes no difference to a restore.
2. **Sort in each screen,** as `sortedCategories` does. Categories need two orders, but accounts need only one. Any list that was missed would stay in random order.

An order set by the user, with move up and down buttons, was also considered. It needs new controls and a change to stored data, which is too much for a handful of accounts.

## Not changing

- The stored data and backup formats. `DATA_VERSION` stays as it is.
- The look of any screen. There are no group headings and no new controls.
- Lists already sorted by something else, such as amount.

## Testing

Tests are written first, with made-up accounts.

- **Unit:** the order by kind, then name, then ID, including names that differ only in case. It holds after loading rows in a different order, and after adding an account, renaming it, changing its kind and deleting one.
- **Browser:** Months covered and Your accounts show the order, and it is the same after a reload. Changing a kind with the keyboard moves the row and keeps focus on its Kind menu.
- The existing axe checks cover these screens, and must still pass.

## Documents

Add the order to the Months covered and Accounts entries in `2026-11-04-living-costs-design.md`.
