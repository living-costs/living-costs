# Aubergine: a new look for every screen

## Why

The owner finds the app cluttered and a bit clunky, and the grey and blue light theme plain. They want better colours, styles, text layout and, where it helps, wording. Backup was their example of a page with too much text and too many functions together, and they said the other screens suffer the same way.

The cause is that nearly everything has the same weight. Category names, "Skip for now", "Save backup" and "Delete loaded data" are all the same blue button, and help text sits level with the user's own figures.

Success: on each screen it is obvious what to look at first and what the main action is, and the owner likes looking at it.

## Goals

- One look, Aubergine, on every screen, in light and dark.
- One main action per view. Everything else is quieter.
- Less text on show, without losing anything the user needs before they act.
- Screens that do several jobs show one at a time.

## Non-goals

- New features, new figures, or changes to how anything is calculated.
- Changes to stored data or backups. `DATA_VERSION` stays as it is.
- Icons, images, animation, or fonts that aren't already on the user's Mac.
- A choice of colour themes. Auto, Light and Dark stay.

It has failed if it looks nicer but takes more clicks for everyday work, or if a figure or warning can no longer be found.

## Constraints

- The CSP, privacy rules and banned-pattern check don't change. There is still one stylesheet, no build step and no dependencies.
- Accessibility stays at today's level: axe clean at WCAG 2.2 A and AA in both themes, a 3px focus outline, 32px targets (24px for the small nav buttons), 320px without sideways page scroll, and nothing shown by colour alone.
- Keyboard behaviour stays: focus after each redraw, number keys and Enter on the Categorise card, and browser Back from an opened view.
- The app keeps working after every pull request.

## Approaches

Three directions were built as clickable mockups of four screens:

- **Aubergine:** a deep plum header, soft white cards, and a summary that stays beside the table. The biggest change from grey and blue, and the most conventional layout.
- **Statement:** white paper, serif headings, thin lines and green. The calmest, but long pages.
- **Dividers:** each tab has its own colour, which fills the page. The most playful, but the page colour keeps changing as you move around.

**The owner picked Aubergine, with the Backup tabs from Dividers.** They then saw every main screen in Aubergine and approved it, after two corrections: draw better dropdown arrows, and show all the categories at once on Categorise, grouped.

For building it, restyling with CSS alone was rejected. It would change the colours and leave the clutter, which comes from the structure of each screen. A new stylesheet plus changes to each screen's layout code fixes both.

The approved mockup is `aubergine-v2.html`, under `.superpowers/brainstorm/27206-1798651345/content/` in the main checkout (gitignored, local only). It is a picture, not code to copy. **Where this document and the mockup differ, this document wins.** The differences are listed at the end.

## The look

### Colours

| Token | Light | Dark | Used for |
|---|---|---|---|
| head | `#3a1c40` | `#2c1731` | Header background |
| page | `#f8f4f8` | `#18111b` | Page background, and the current tab |
| surface | `#ffffff` | `#241a28` | Cards |
| ink | `#2a1a2d` | `#f1e9f3` | Text |
| muted | `#6a5870` | `#bba9c0` | Secondary text |
| line | `#e7dde9` | `#3e3043` | Thin rules and card edges |
| control | `#9a859f` | `#8d7893` | Borders of inputs and quiet buttons |
| accent | `#7b2d80` | `#dfa6e3` | Main buttons, links, focus outline |
| on-accent | `#ffffff` | `#2c0f30` | Text on accent |
| soft | `#f4e8f5` | `#3a2540` | Row hover, highlighted panels |
| bar | `#b06bb5` | `#b57aba` | Chart bars |
| danger | `#a3182b` | `#ff9aa5` | Clear, delete, errors |
| attention | `#f4b93a` on `#2b1c00` | same | Suggestions only |

They stay as `light-dark()` pairs at the top of `styles.css`. **Yellow means a suggestion is waiting**, as now, and nothing else. The Accounts and Backup dots use the button's own text colour, as they do today.

### Type and shape

- Avenir Next, which every Mac has, falling back to the system font. Its figures line up in columns.
- Three heading sizes: screen title, section title, and small muted labels for table columns.
- Cards have 10px corners, a thin line, and no shadow. Content is centred, up to 74rem wide.

### Parts every screen shares

- **Header:** the button groups and tabs stay as they are, on plum. The current tab takes the page colour and joins it.
- **Buttons:** solid for the one main action, outlined for the rest, red outline for destructive ones.
- **Text buttons:** names that open something, and small row actions such as Undo and Rename, are plain bold text that underlines on hover. They stay real buttons with 32px targets.
- **Dropdowns:** the browser's arrow is replaced by a thin chevron with proper spacing, on every dropdown. It is drawn in CSS, with no image. A dropdown can't hold a drawn shape itself, so one shared helper wraps each in an element that does. The list that opens is still Chrome's own. In tables, the dropdown's border shows only on hover and focus, and the chevron always shows.
- **Tables:** thin rules, small muted column labels, and a soft highlight on the row under the pointer. The second line of a cell holds secondary detail.
- **Section tabs:** a rounded strip under the title, for screens that do several jobs. The strip is a labelled group of pressed buttons, like Buckets' Show filter. The chosen section survives redraws and goes back to the first when the screen is entered from the nav.
- **Help text:** the blue bar and ⓘ go. Help is one short muted line, or folded behind a question when it is only sometimes needed. Text needed before a destructive or irreversible act is never folded.
- **Notices and errors** keep their wording and roles, restyled as soft panels.

## Screens

### Typical month

- One line at the top: the number of complete months on the left, and From, to and Compare with on the right. "Latest 12 months" joins it when a different window is chosen.
- **The summary card sits on the left and stays in view** while the tables scroll, so Ticked updates where the user can see it. If the window is too short to show the whole card, it scrolls normally.
- Remaining is the largest figure. Its parts, and Ticked, stay as they are. Parts that open are text buttons ending in ›.
- "What is 'not accounted for'?" folds out below.
- In the tables, the type and range move under the category's name, and a range with equal ends shows one amount. The annual total is dropped from that line, since Per year already has it.
- The separate "Uncategorised … not included" line and its Categorise button go. The Uncategorised part opens the same items, and the Categorise tab is always there.
- **Comparing a month** makes the summary a wide table, so it goes above the tables, full width.
- Notices about missing statements and too few months stay above the summary.

### Categorise

- **Progress:** "84% categorised", a bar, and "31 buckets left". The money amounts go. When there is no percent, only the buckets left are shown, as now.
- **Top card:** the bucket's name, one line of totals, its months as bars, up to three example transactions, and Skip for now and Stop here.
- **Months are bars.** Each covered month is still a button that lists its transactions with Counts as. The label is rounded to whole pounds. The exact amount shows on hover and focus, and is what a screen reader hears. Not covered, unusual and pressed months each stay distinct without relying on colour. Refund months can't be drawn as a height, so they show their amount and an outlined stub. With several accounts there is one row of bars each, on the same scale.
- **What is this for?** Every category is visible at once, each shown once, as a text button in columns:
  - Variable, Annual, Fixed and One-off spending
  - Savings
  - Income and contributions
  - Not counted (transfer and ignore)

  Groups come from each category's kind and budget type, so new categories land in the right place. Empty groups are left out.
- **Number keys** stay with the same first ten categories as now, shown beside each one in its group. Those come first in the group, in key order, and the rest are by name.
- **A suggestion** shows as "Looks like Coffee shops" with Accept beside the question, and is highlighted in yellow in its place in the list, with "suggested" in its accessible name. Enter still accepts it.
- All 41 default categories fit in a 1280 × 800 window without scrolling, for a bucket with one account.
- Looks related, unusual amounts, repeating amounts and flagged rows follow in their own cards, below the categories.

### Buckets

- Search, Show and Category on one line, with the hint as placeholder text. Labels stay for screen readers.
- The merge bar appears once something is ticked, with how many are selected, Merge… (from two) and Clear. The count is still announced.
- The Suggested column goes. A suggestion shows in the Category column as a yellow chip with Accept and Choose another, which shows the dropdown.
- Column headings that sort are text buttons with an arrow on the sorted one.

### Transactions

- All filters on one line. The account goes under the description.
- Counts as reads "Groceries", not "Use bucket's category (Groceries)", when the bucket decides. The option that returns a transaction to its bucket's category keeps the longer wording in the opened list. A note appears only when the user moved or split the transaction, such as "Moved by you, bucket is Shopping". A split shows its parts.
- These changes apply wherever this list is used, including opened buckets, categories and months.

### Transfers

- Section tabs: **Suggested** (with its count), **Confirmed**, **Not transfers**, **Cards you don't import**.
- Each pair is one row reading from → to, with account, description and date on each side and the amount between.
- "How do transfers count?" folds out below.

### Categories

- New category… is a button at the top that opens the existing form.
- The two help panels are shortened and folded behind "What do kind and budget type mean?".
- The list is grouped by kind, with its dropdowns, Rename and Delete as now.

### Accounts

- Section tabs: **Import**, **Months covered**, **Your accounts**.
- Import has the drop area and, when statements are due, the Ready to import card beside it.
- An import in progress is kept when looking at another section and coming back, as it is now for other screens.
- Months covered keeps the full month and year in each column's accessible name, and says None where a statement is missing.
- Your accounts has a card for each account, with its kind and its statements.
- The later import steps keep their order, wording and layout, in the new style.

### Backup

- Section tabs: **Save**, **Restore**, **Start again**.
- **Save:** when the last backup was and whether anything has changed since, the button, and: "Backups aren't encrypted, including in Google Drive. The file holds every transaction, with dates, amounts, descriptions and account details."
- **Restore:** "Replaces everything in this browser with the backup." and the file button. A refused file's errors show here.
- **Start again:** Clear categorisation and Delete all data, each saying what goes and what stays. Both still ask for confirmation.

### Help

- What the app does, then the steps numbered, with what a bucket is. Privacy sits alongside: nothing leaves the browser, data doesn't follow you to another browser or computer, and backups aren't encrypted.
- "Got it" and "Import a statement" work as now.

### Opened categories, buckets and parts, the split and merge dialogs, and start-up messages

These keep their layout and wording and take the new style. The month grid in opened categories becomes the same bars as Categorise.

## Bucket names

A bucket is named after statement text, which is in capitals. Names are shown in ordinary case: "Tesco Stores", not "TESCO STORES".

- It is display only. The stored name, search, sorting and backups don't change.
- Only a name that is still the bucket's own statement text is changed. One the user typed is shown exactly as typed.
- A word with no vowels stays in capitals, such as HMRC or DVLA, and so does a word with a digit. A short owner-editable list in `src/tuning.js` covers the others, such as EE and IKEA.
- Transaction descriptions are always shown exactly as the bank wrote them.

## Delivery

Five pull requests, each passing `npm run check`:

1. **Foundations:** colours, type, header, buttons, dropdowns, cards, tables and help style. Every screen changes colour here.
2. **Typical month.**
3. **Categorise,** with the month bars, which opened categories share, and bucket names.
4. **Buckets, Transactions and Categories.**
5. **Transfers, Accounts, Backup and Help,** with section tabs.

Until the last one, some screens have the new colours with the old layout. Merging to `main` publishes the site, so that is visible, and the app has no users yet.

Each pull request updates the main design document's description of what it changes. The first replaces "Look and accessibility follow Mortgage Split" there; the accessibility half of that section stays. `CLAUDE.md` needs no rule changes.

## Testing

- Browser tests that check wording or structure change with their screen. A test is only removed if what it covers is gone, and the pull request says so.
- Every screen and section: axe in both themes, 320px, target sizes and focus outline.
- New tests: section tabs, including focus and returning to the first; the month bars' accessible names and exact amounts; category grouping, each category once, and unchanged number keys; the merge bar; the sticky summary, and its short-window case; bucket names, as unit tests.
- The figures on Typical month are the same before and after.

## Differences from the mockup

- **"Show all 27" on Categorise is left out.** It would be a new feature. Clicking a month already lists its transactions.
- **The dots on Accounts and Backup aren't yellow,** and nor is the one on the Save section, so yellow keeps its one meaning.
- **Refund, not covered and unusual months** aren't drawn in the mockup and are described above.

## Left to the builder

- Class and function names, and how the shared parts are divided between files.
- Column widths, spacing, and where layouts collapse on narrow windows.
- The starting list of words kept in capitals.
