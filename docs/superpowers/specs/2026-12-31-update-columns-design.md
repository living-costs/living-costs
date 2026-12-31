# Update an account's columns when its bank changes the CSV format

## Why

A bank changed its export from `Transaction Date,Transaction Type,Transaction Description,Amount,Balance` to `Transaction Date,Transaction Type,Transaction Description,Debit Amount,Credit Amount,Balance`. The app can read both, but an account's saved columns can't be changed. The new files are refused with "Missing column: Amount", and a new account would split the history in two.

Success: the owner imports a new-format file into the existing account, choosing only the debit and credit columns, and the account's transactions and categories stay as they were.

## What it does

When a file's columns don't match the chosen account's saved setup, the "Check the account" step offers **Update columns**:

```
Check the account
  These columns don't match Savings's saved setup.
  Missing column: Amount.
  If the bank has changed its file format, update the columns.
  If the files are for another account, choose again.

  [Update columns]  [Choose again]  [Cancel]
```

- **Update columns** opens the existing "Set up columns" form, for the columns only. The account's name, kind and currency aren't shown and don't change.
- **Filled in from the saved setup:** every column that is still in the file exactly once, the amount style, and "Purchases are positive". Anything else is left for the user to choose. The app doesn't guess that Debit Amount and Credit Amount replace Amount.
- **The preview** shows the first rows as they will be read, so a wrong sign can be seen before importing.
- **Then the import carries on as usual.** The new columns replace the old ones when the import is saved. Cancelling leaves the old ones in place.
- **Nothing new in the file:** if every row is already imported, the Summary offers **Save columns** in place of Done, so the new columns aren't lost. (Added while planning.)
- **Also on Covered period:** a secondary Update columns button goes back to the columns, filled in as they are now, even when the file matches the saved ones. Without it, wrong columns couldn't be corrected once saved, because later files would match them. For a new account it returns to the setup form with everything kept. (Owner's decision, 2026-12-31, after review.)
- **Import anyway** stays when every saved column is still in the file, for example when the bank only added a column. It's no longer offered when a saved column is missing or appears twice, because the import could only be refused.

## Behaviour to know about

- An old-format file imported later needs its columns updated again.
- Undoing the import removes its transactions but keeps the new columns.
- Overlapping rows are recognised by date, amount and exact description, as now. If the bank also changed its descriptions, those rows come up for review. This hasn't been checked, because there was no new-format file to look at.
- If the saved account number column is gone, it's left as None. The remembered account number stays, and is checked again if a later setup has such a column.

## Non-goals

- Remembering more than one format per account.
- Recognising a bank's new format automatically.
- Editing columns outside an import.

## Constraints

- No change to stored data or backups, so `DATA_VERSION` stays the same.
- Tests use made-up rows. Unit tests cover what is filled in. Browser tests cover updating and importing with an overlap, cancelling, and when Import anyway is offered, with axe, keyboard and 320px checks on the changed steps.
- The main design doc's "Wrong account" line is updated, and `CLAUDE.md`'s In scope list gains "Update an account's saved columns during an import, when the bank changes its file format".

## Approaches

1. **Replace the saved columns (the owner's choice, 2026-12-31).** Small, with no change to stored data. Going back to an old-format file means updating again.
2. **Remember several formats per account.** Either format imports without asking, but it needs a new data version and a backup upgrade step. That only pays off when mixing old and new files.

## Left to the builder

Exact wording, and how the form is split between setting up an account and updating one.
