# Accounts button: a dot when statements are ready to import

## Why

The owner wants a reminder to download and import the latest statements, shown the same quiet way as the Backup dot. Accounts have different statement dates, so the reminder waits until an update is worth sitting down for.

Success: about once a month the dot comes on, the Accounts screen says which accounts to fetch, and one session clears it.

## What it does

From the 7th of each month, the Accounts nav button shows a dot if any account is missing a statement that should be out by then. The Accounts screen lists those accounts first:

```
Ready to import
  Current account   covered to 30/11/2026, next to about 31/12/2026   [Skip this month] [Stop reminding]
  Credit card       covered to 05/12/2026, next to about 05/01/2027   [Skip this month] [Stop reminding]
```

- **On until done:** the dot stays until each listed account is imported, skipped or stopped, including into the first days of the next month. The list and the dot always agree.
- **Skip this month:** for a quiet account with nothing to import. It hides the account until the next monthly check. There is no undo: the account can still be imported at any time.
- **Stop reminding:** for a closed account. Its card under "Your accounts" then says "Reminders are off" with a "Turn reminders on" button.
- **Nothing ready:** the section isn't shown. It is also hidden during an import, like the rest of the screen.
- **Never listed:** accounts with no imported statements, and placeholder cards.
- **Look:** the Backup dot's style, in the same corner. No nav button moves or resizes.
- **Not the dot alone:** the button's accessible name becomes "Accounts, statements ready to import".

## Working out the next statement

Only the covered dates stored with each import are used. CSV files carry no statement date.

1. **Covered to** is the latest covered date across all the account's imports.
2. **Usual end day** comes from the end dates of the account's latest 6 imports, so a changed statement day soon settles. It is the day of the month that most of them end near, within 5 days either way and counting across month ends. It needs at least two such ends, in different months, and more than half of all the ends. Odd ones, such as a half month, are ignored. A usual day of 28 or later means the last day of the month.
3. **Next statement end** is the first usual end day after "covered to". If "covered to" is within 5 days before a usual end day, that statement counts as imported and the next one is a month later. This allows for files whose last transaction falls a little before the statement ends.
4. **No usual end day**, such as one 12-month file: the next end is "covered to" plus one month, or the last day of a shorter month.
5. **Ready** means the next end is on or before the latest monthly check. That is the 7th of this month, or of last month if today is before the 7th. Today is the local date.

| Imports end | Next end | Listed from |
|---|---|---|
| 31 Oct, 30 Nov, 31 Dec | 31 Jan | 7 Feb |
| 31 Oct, 30 Nov, 14 Dec | 31 Dec | 7 Jan |
| 5 Oct, 4 Nov, 5 Dec | 5 Jan | 7 Jan |
| 10 Oct, 10 Nov, 10 Dec | 10 Jan | 7 Feb |
| 20 Dec (one 12-month file) | 20 Jan | 7 Feb |

## Non-goals

- Pop-ups, browser notifications, counts, or a reminder date per account.
- Finding gaps in older months. The accounts-by-month table already shows them.
- Links to bank websites.

## Constraints

- Two optional fields on the account: the monthly check that was skipped, and reminders off. Both are in backups and validated on restore. Whether an account is ready is worked out on each redraw and never stored.
- `DATA_VERSION` goes from 4 to 5, following the checklist in `src/migrate.js`. The step changes no data: missing fields mean not skipped, and reminders on.
- The check day (7), the 5-day allowance and the 6 imports live in `src/tuning.js`.
- `CLAUDE.md` gains an In scope line and the two account fields. The main design doc's model, tuning and navigation sections are updated to match.
- The PR description ends with the reminder to tag `data-v5`.

## Approaches

- **Monthly check (the owner's pick):** one session a month. A statement that ends after the 7th waits for the next month's check.
- **When every account is due:** also one session, but importing the first account turns the dot off while the others still need doing.
- **When any account is due:** the most prompt, but the dot is on for much of the month.

## Known limits

- A very quiet month, whose last transaction is more than 5 days before the statement ends, can leave an account listed after its import. Choosing "Whole month" or widening the covered period during import avoids it, and "Skip this month" clears it.
- After a statement day changes, an account can be listed wrongly for the first month or two, until three imports have the new day. "Skip this month" clears it.
- A file with no new transactions saves nothing, so it doesn't move "covered to". "Skip this month" clears this too.
- Skipping or stopping changes account data, so it turns on the Backup dot.

## Left to the builder

- Names of the fields, tuning values and module. The rules above belong in a pure module that is given today's date.
- One shared style for both dots, in place of the Backup-only class.
- Where focus goes when a listed account disappears. The screen's heading is the usual fallback.
- Unit tests: every row of the table, short months, the year end, ends either side of a month end, today on the 6th and the 7th, skip expiring at the next check, stop and turn on, undoing an import, placeholders, backup round trip and invalid values.
- Browser tests with a fixed clock: the dot, its accessible name and the list together; import, skip, stop and turn on; no nav button moving at full width or 320px; and the existing accessibility checks. Existing tests that find the Accounts button by exact name need checking, as old fixture dates will now turn its dot on.
