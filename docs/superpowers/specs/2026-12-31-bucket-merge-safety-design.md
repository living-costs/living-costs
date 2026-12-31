# Safer bucket merges, splitting and renaming: design

Date: 2026-12-31. Status: approved by the owner on 2026-12-31.

## Why

The owner finds it too easy to merge buckets. "Merge into this" on the Categorise card saves on one click, and the merge dialog on Buckets doesn't say that a merge can't be undone. There is also no way to separate a merged bucket, short of restoring a backup or clearing every decision, and no way to rename a bucket.

**Goals:** nobody merges by accident; a merged bucket can be split again at any time, including one merged before this change; any bucket can be renamed.

**Not goals:** an exact undo that restores old names and categories; moving single transactions between buckets (Counts as already changes a transaction's category); changes to the normaliser. No new dependencies.

"Claude's call" marks a detail the owner hasn't discussed.

## Approaches

- **A. Warn, split and rename (chosen).** Fixes the cause and gives a way back at any time. Names and categories from before the merge are not restored.
- **B. Remember each merge, with a real Undo.** Exact, but changes the data version, can't help with past merges, and needs rules for anything changed since the merge.
- **C. Warn and rename only.** Smallest, but a mistaken merge still means restoring a backup.

The owner asked for simpler wording than first proposed: no mention of Stopped marks, and "split a bucket", never "split a text".

## 1. Merging

"Merge into this" becomes "Merge into this…" and opens the dialog Buckets uses. Nothing merges without it.

```
Merge buckets
These 2 buckets will become one. You can't undo this.
You can split the bucket later, but you may need to recategorise.

Name to keep   (•) Corner Bakery   ( ) Bakery Leeds
Category       [Groceries v]
                                       [Merge]  [Cancel]
```

- The dialog moves out of `src/ui/buckets.js` into a module both screens use.
- From the card, the defaults are what one click does today: the card's name, and its category or else the other bucket's. The card's bucket is always the one that survives, whichever name is kept, so the card stays put.
- Claude's call: on both screens focus starts on Cancel, so pressing or holding Enter can't merge by accident. Cancel and Escape return focus to the button that opened the dialog.

## 2. Splitting a bucket

An opened bucket has a "Split bucket…" button when it holds more than one description. A description is the normalised statement text that import groups by.

```
Split bucket
Choose what to move to a new bucket.

[ ] Corner Bakery    14 transactions
[x] Bakery Leeds      3 transactions

Both buckets stay in Groceries. Change either on the Buckets screen.
                                       [Split]  [Cancel]
```

- Everything ticked moves to one new bucket. With none or all ticked, Split shows an error: "Choose at least one, and leave at least one."
- **Category:** both keep the current one, so no transaction changes category. A Fixed category's typical month is worked out per bucket, so its figure can still change, as it does on merging. With no category, that line is left out.
- **Name (Claude's call):** the new bucket is named after its ticked description with the most transactions. If the original was named after a description that moved, it takes the name of its largest remaining one. A name the user typed stays on the original.
- **Afterwards (Claude's call):** the Buckets list shows, with focus on the new bucket, ready to recategorise. Search and filters are cleared only if they would hide it.

What moves, in a new `splitBucket` in `src/buckets.js`:

- **Transactions** in this bucket with a ticked description. Overrides and splits are held by fingerprint, so they are kept.
- **Keys** this bucket owns for those descriptions, so future imports follow. A description can be here without its key, through an amount rule or a normaliser change. Its transactions still move, and the key stays with its owner.
- **Amount rules** that point to this bucket and match a ticked description.
- **Examples** are rebuilt for both buckets, and a Stopped mark is kept on both.

Descriptions come from the bucket's keys, its rules and its transactions, so one with no transactions left is still listed.

Limits, both rare:

- A bucket made from a repeating amount, then merged back into the bucket it came from, has the same description and can't be split out.
- If the bucket is the repayment bucket of a card you don't import, that link stays with the original.

## 3. Renaming a bucket

- An opened bucket has a Rename button beside its name. It becomes a text box holding the shown name, with Save and Cancel, as on Categories. Enter saves and Escape cancels.
- A blank name shows "Enter a bucket name." Spaces at the ends are removed. Saving the name unchanged stores nothing.
- A typed name is shown exactly as typed, everywhere, including the bank's own text in capitals ("LIDL" for a bucket shown as "Lidl"). The bucket stores `ownName: true` to say the user typed its name. (Agreed with the owner on 2026-12-31, after planning first left this out.)
- The mark goes with the name: a merge keeps it when the kept name has it, a split leaves it on the original, and a name typed for an amount rule's bucket has it too. Clear categorisation removes it. `DATA_VERSION` goes from 5 to 6, with nothing to convert.
- Claude's call: two buckets may share a name, as they can today.
- Claude's call: Rename is on the opened bucket only, not on the Categorise card.

## Testing

Tests come first.

- **Unit:** `splitBucket` for keys, transactions, rules, names, examples, category and Stopped; a description whose key belongs elsewhere; one with no transactions; importing after a split; splitting leaves a Variable category's totals unchanged. `renameBucket` for trimming, blank and unchanged names. A backup made after both restores.
- **Browser:** merging from the card and from Buckets, including Cancel, Escape and Enter; splitting and recategorising; renaming, then importing more. All by keyboard, with focus checked.
- **Accessibility:** axe on both dialogs and the rename form, including their errors, and no sideways scrolling at 320px.

## Documents

- `CLAUDE.md`, In scope: "Manual bucket merging" becomes "Manual bucket merging, splitting and renaming".
- The main design's Looks related and All buckets sections describe the dialog, Split bucket and Rename.
