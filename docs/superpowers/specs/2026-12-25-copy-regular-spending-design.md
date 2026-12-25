# Copy Regular spending for a spreadsheet

## Why

The owner keeps the household budget in a Google Sheet, where some categories are personal and some are shared with others in the household. They want Typical month's Regular spending figures in that sheet without retyping them.

Success: click one button, click a cell in the sheet, paste, and the categories and monthly amounts land in two columns as text and numbers.

## What it does

A **Copy for a spreadsheet** button sits alongside the Regular spending heading on Typical month, on the same line (the owner's choice). The status message follows it. On a narrow screen they wrap below the heading:

```
Regular spending  [Copy for a spreadsheet]  Copied 14 categories.
   Category      Type       Per month   Per year
```

It copies a header row, then one row per category, for the selected window:

```
Category     Per month
Council tax  180.00
Groceries    412.50
```

- **Format:** tab-separated plain text, which spreadsheets paste into columns.
- **Rows:** the table's rows, including "(not itemised)" card rows. No total row, because the owner splits rows into personal and shared.
- **Order:** alphabetical by category name, ignoring case, so the order stays steady between copies (the owner's choice). The table on screen stays largest first.
- **Amounts:** plain decimals with the currency's own number of places, no symbol or thousands separator. A net refund is negative.
- **Comparing a month:** still copies the typical figure, headed "Per month". Rows that exist only because of the compared month are left out.
- **Ticks** have no effect.
- **Names:** tabs and line breaks become spaces. A name starting with `=`, `+`, `-` or `@` gets a leading `'`, so a spreadsheet reads it as text, not a formula. Amounts are never changed this way. A name starting with `"` is wrapped in quotes with its own quotes doubled, so it can't swallow the rows after it (added while planning).
- **Feedback:** a status message says "Copied 14 categories.", or "Couldn't copy. Your browser blocked access to the clipboard." It is announced to screen readers, and focus stays on the button. "Copied" goes after five seconds (`copiedMessageSeconds` in `src/tuning.js`; the owner's request). A failure stays until the next copy. A redraw clears either.
- **No rows to copy:** no button.

## Non-goals

- Income, Contributions or Savings tables, or other columns.
- Marking categories as personal or shared in the app.
- Saving a file, or reading the clipboard.
- Stored data changes. `DATA_VERSION` stays the same.

## Constraints

- The copy happens only on a click, through `navigator.clipboard.writeText`. It makes no network request. The clipboard is outside the app, so what is pasted elsewhere is the user's choice.
- `CLAUDE.md` gains an In scope line: "Copy Typical month's Regular spending (category and per month) for pasting into a spreadsheet."

## Approaches

- **A. Download a CSV.** Gives a dated file to keep and works with any spreadsheet. Takes more steps each time, leaves an unencrypted file in Downloads, and means changing the JSON-only save code.
- **B. Copy to the clipboard.** Quicker, with no file to tidy up. Keeps no record, and pasting over a longer, older list leaves rows to clear.

The owner first asked for A, then picked **B**, because the figures go straight into a Google Sheet.

## Left to the builder

- A pure function builds the text from the rows and currency, separate from the screen code, reusing `decimalString` and `currencyExponent` from `src/money.js`.
- Unit tests: header, order, decimals (including a currency without two places), negatives, compared-month-only rows, and awkward names.
- Browser tests: the copied text has the table's categories and amounts, the status message, a blocked clipboard, and the existing accessibility checks.
- By hand: the owner pastes into a real Google Sheet, including a category named like a formula.
