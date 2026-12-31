// How a bucket's name and a transaction's text are shown. A bucket is named after its statement
// text, which banks print in capitals, so it is shown in ordinary case. Some banks also put the
// merchant's name in the text twice, so the second copy is left out. Display only: the stored
// text and names, search and sorting don't use this.

import { normalise } from './normalise.js';

/** @typedef {{displayName: string, ownName?: true, keys: string[], exampleRawTexts: string[]}} Named the parts of a Bucket used here */
/** @typedef {{keepCapitals: string[], repeatedNameColumn: number}} ShowTuning the values used from src/tuning.js */

/**
 * Statement text without a second copy of the name, such as "EXAMPLE BAKERY, Leeds" for
 * "EXAMPLE BAKERY        Example Bakery, Leeds". Capitals and spacing may differ, and the copy may
 * be cut short. What follows the copy stays, up to a tab: after that comes a cut-off foreign
 * amount. Text with no such copy is returned unchanged, and so is
 * text whose copies are spaced so differently that a search for the result would miss it.
 * @param {string} rawText
 * @param {number} column the copy must start after this many characters, so a name that repeats
 *   itself ("BORA BORA") is safe
 * @returns {string}
 */
export function withoutRepeat(rawText, column) {
  for (const { index } of rawText.matchAll(/(?<=\s)\S/g)) {
    if (index < column) continue;
    const first = rawText.slice(0, index).trimEnd();
    let i = 0;
    let j = index;
    let same = 0; // characters matched, ignoring capitals and spacing
    while (i < first.length) {
      while (/\s/.test(first[i])) i++;
      while (/\s/.test(rawText[j] ?? '')) j++;
      if (j >= rawText.length) break;
      if (first[i].toUpperCase() !== rawText[j].toUpperCase()) { same = 0; break; }
      i++; j++; same++;
    }
    if (same === 0) continue;
    if (i >= first.length) {
      if (/[\p{L}\p{N}]/u.test(rawText[j] ?? '')) continue; // the start of a longer word
      const once = (first + rawText.slice(j).split('\t')[0]).replace(/[,\s]+$/, '');
      // Search looks in the stored text, so what is shown must be found there.
      return rawText.toUpperCase().includes(once.toUpperCase()) ? once : rawText;
    }
    // A cut-off copy. A much shorter match is only a word that happens to start the same.
    if (same * 2 >= first.replace(/\s/g, '').length) return first;
  }
  return rawText;
}

/**
 * A bucket's name without a repeat, still in capitals. A stored name has lost the spacing that
 * shows the repeat, so this works from the example text it came from.
 * @param {Named} bucket
 * @param {number} column
 * @returns {string}
 */
function plainName({ displayName, ownName, keys, exampleRawTexts }, column) {
  if (ownName || !keys.includes(displayName)) return displayName;
  const example = exampleRawTexts.find((raw) => normalise(raw) === displayName);
  if (example === undefined) return displayName;
  const once = withoutRepeat(example, column);
  if (once === example) return displayName;
  const name = normalise(once);
  // The normaliser drops words with long numbers, which can leave nothing without the copy.
  return name === normalise('') ? displayName : name;
}

/**
 * The name to show. Only a name that is still one of the bucket's own statement texts changes, so
 * one the user typed stays as typed. `ownName` marks a typed one that is also statement text. A word stays in capitals when it has a digit, has no vowel
 * (initials, such as HMRC) or is in `keepCapitals`.
 * @param {Named} bucket
 * @param {ShowTuning} tuning
 * @returns {string}
 */
export function shownName(bucket, { keepCapitals, repeatedNameColumn }) {
  if (bucket.ownName || !bucket.keys.includes(bucket.displayName)) return bucket.displayName;
  return plainName(bucket, repeatedNameColumn).split(' ').map((word) => {
    const plain = word.normalize('NFD').replace(/\p{M}/gu, '');
    if (/\d/.test(word) || keepCapitals.includes(word) || !/[AEIOUY]/i.test(plain)) return word;
    return word.toLowerCase().replace(/\p{L}/u, (letter) => letter.toUpperCase());
  }).join(' ');
}

const plain = (/** @type {string} */ s) => s.trim().replace(/\s+/g, ' ').toUpperCase();

/**
 * Whether a statement's text says no more than the bucket's name, leaving out any repeat. Only
 * capitals and extra spaces may differ.
 * @param {string} rawText
 * @param {Named} bucket
 * @param {ShowTuning} tuning
 * @returns {boolean}
 */
export const isBucketName = (rawText, bucket, { repeatedNameColumn }) =>
  plain(withoutRepeat(rawText, repeatedNameColumn)) === plain(plainName(bucket, repeatedNameColumn));

/**
 * A transaction's text to show in a list. Text that is only its bucket's name is shown as the
 * name is, so the two don't read as a repeat. Anything else stays as the bank wrote it, without a
 * second copy of the name.
 * @param {string} rawText
 * @param {Named|undefined} bucket the transaction's bucket
 * @param {ShowTuning} tuning
 * @returns {string}
 */
export function shownText(rawText, bucket, tuning) {
  return bucket && isBucketName(rawText, bucket, tuning) ? shownName(bucket, tuning)
    : withoutRepeat(rawText, tuning.repeatedNameColumn);
}
