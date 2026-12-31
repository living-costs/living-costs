# Aubergine follow-ups: design

Date: 2026-12-31. Status: approved by the owner on 2026-12-31.

## Why

After using the Aubergine redesign (PRs #45 to #49), the owner listed eight things to put right. Most are small. Two needed a new look, which they chose from mockups: how an unusual month is marked, and the Months covered table, which gets too wide as months are added.

**Goals:** the ten changes below, and a README that describes the app as it is.

**Not goals:** changes to stored data (`DATA_VERSION` stays as it is), to any total, or to how buckets, search and sorting work. No new dependencies.

"Claude's call" marks a detail the owner hasn't discussed.

## Changes

### 1. README

"Using it" is rewritten to match the app. It still says to re-import statements after restoring a backup, which is no longer needed, and it misses most newer features. It stays a short guide, not a full feature list.

### 2. Untick all

- A small text button, "Untick all", after the ticked names in Typical month's summary, with or without a compared month. It shows only while something is ticked.
- It clears every tick.
- Claude's call: the button disappears when pressed, so focus moves to the hint that replaces the names, "Tick categories to add them up here."

### 3. Dropdown arrows

The shared arrow moves up by 1 to 2px, on every dropdown. The exact amount is settled in the browser.

### 4. Month lists

From, to and Compare with on Typical month list months oldest first. "No month" stays at the top of Compare with.

### 5. Bars

**Unusual months** (Categorise, and a category opened from Typical month):

- The bar is solid, like the others.
- "High" or "Low" shows above the amount, in the theme's red. The amount is no longer bold.
- Screen readers hear "unusually high" or "unusually low" in place of "unusual".
- The test is unchanged, more than `unusualMonthPercent` from the median of that account's own months, with one exception: when the median is £0, no month is marked. Today a yearly payment is always marked.
- Claude's call: a marked month whose money went the other way, such as a refund, is "Low".

**The usual month,** for Variable categories opened from Typical month only:

- Each account's row of bars has a faint dashed line at its median, behind the bars and amounts, labelled "Usual £306" at the right.
- It isn't drawn when the median is £0 or less.
- It is hidden from screen readers, because the same figure is already in the text above the bars.
- Fixed and Annual have no line, because the figure beside the account name isn't a median there. Categorise has none, because a bucket there usually has no category yet.

**The compared month** on Typical month is a solid bar in the darker accent colour, not an outline. It is always the lower of the two bars, and the key shows both, so colour isn't the only difference.

Unchanged: striped bars for part-covered months, which already say "part", and the thin outlined stub for a refund month.

### 6. Cards not itemised

Adding a card under Transfers, "Cards you don't import", makes a category called "*Card name* (not itemised)".

- On Categorise these get their own group, "Cards not itemised", instead of being under Variable spending. Claude's call: it sits below One-off spending.
- On the Categories screen they get their own section with the same title, straight after Spend.
- A category belongs there when its kind is Spend and its name contains "(not itemised)", ignoring case. Budget type doesn't matter.
- This is only where they are listed. They still count as before, number keys don't change, and each category appears once.

### 7. Months covered

- One table for each calendar year, newest first, with twelve equal columns from January to December. More months add tables down the page, not columns.
- Each cell is that month's transaction count, without the tick or "Partial":

  | Cell | Look |
  |---|---|
  | Whole month | Filled |
  | Part of the month | Dashed border, no fill |
  | No statement | "None" in muted text with a thin plain border |
  | Before the first or after the last month covered by any account | Blank |

- A small key under the tables explains the three looks.
- Screen readers still hear the full month and year for each column, and "part of the month" on part-covered cells.
- A card that isn't imported still says "Not itemised" across its row.
- Claude's call: in a narrow window twelve columns can't fit, so the tables scroll inside their card. The page itself never scrolls sideways.

### 8. Repeated descriptions

Bucket names are shown in ordinary case, so a bank's text in capitals next to one looks like a repeat.

- **Categorise examples:** an example whose text is the same as the bucket's name leaves the text out and keeps its date and amount.
- **Transaction lists,** on every screen that has one: a description that is the same as its bucket's name is shown in the same ordinary case.
- "The same" ignores capitals and extra spaces only. Longer bank text, such as "CARD PURCHASE TESCO STORES 2041", stays exactly as the bank wrote it.
- If the user has renamed the bucket, the bank's text no longer matches and stays as it was.
- Display only: stored text and search don't change.

### 9. Categories screen headings

The section headings (Spend, Income and so on) use the same red as Delete, and are slightly larger. This widens the Aubergine design's rule that red means delete, clear or an error: red now also marks High and Low, and these headings.

### 10. Documents

The main design (`2026-11-04-living-costs-design.md`) is updated where it describes Months covered, unusual months and category groups. `CLAUDE.md` doesn't need to change.

## Approaches

The look of items 5 and 7 was chosen from mockups:

- **Unusual months:** High and Low in words, a darker bar with an arrow, or a line at the usual month. The owner chose the words, plus a faint line for Variable categories. Words need no key, and they work for a £0 month, which has no bar to colour.
- **Months covered:** a table for each year, one year at a time with buttons, or a strip per account with the gaps in words. The owner chose a table for each year. It shows every gap without clicking and keeps the counts.

For recognising a "(not itemised)" category:

- **By name (chosen).** The app writes those words itself, so it works on existing data with no upgrade. Renaming a category without them moves it back under Variable spending.
- **By following the card's repayment bucket.** This survives a rename, but moving that bucket to Groceries would move Groceries into the group.
- **By a mark saved on the category.** The most robust, but it needs a data version and an upgrade step that would find existing ones by name anyway.

## Testing

- Unit tests first for: High, Low and the £0 median; recognising and grouping "(not itemised)" categories; splitting months into years, including blank months; and when a description matches its bucket's name.
- Browser tests for each changed screen: Untick all and its focus, month order, solid bars and their labels, the usual line on Variable only, both not itemised groups, the year tables, and descriptions.
- axe on the changed screens in light and dark, and no sideways page scrolling at 320px.
- Existing tests that describe the old look are updated to this design. No check is weakened.

## Delivery

Two pull requests: the app changes, then the README, so that it describes the finished app.

## Left to the builder

Names, how code is divided between files, exact spacing, the shade and thickness of the usual line, and the window width where Months covered starts to scroll.
