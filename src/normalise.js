// Normaliser v2: raw bank description -> bucket key. Prefer too many buckets over wrong merges.

// Names the frozen copies only (src/normalise-vN.js). Changing it triggers nothing: a rematch runs
// only for a DATA_VERSION step in src/migrate.js that sets rematchFrom.
export const NORMALISER_VERSION = 2;

/** Processor and bank prefixes, stripped repeatedly from the start. */
export const PREFIXES = ['PAYPAL *', 'SQ *', 'SP ', 'MOLLIE *', 'ZETTLE_*', 'SUMUP *', 'CARD PURCHASE '];

const MONTHS = 'JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC';
// A foreign amount, which some banks put after a tab and may cut short: "12.50 US", "1,250.00 USD"
// or "12.". One cut before its decimal point is kept, because a bare number could be a branch.
const FOREIGN_AMOUNT = /^\d[\d,]*\.\d{0,3}\s*[A-Z]{0,3}$/i;
const TRAILING_REF = /\*[^\s*]*$/;
const DATE_PATTERNS = [
  new RegExp(`\\b\\d{1,2}(${MONTHS})\\d{2}(\\d{2})?\\b`, 'g'),
  new RegExp(`\\b\\d{1,2}(${MONTHS})\\b`, 'g'),
  /\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g,
];
const SORT_CODE = /\b\d{2}-\d{2}-\d{2}\b/g;
// The lookbehinds let a match start only where a run does. Without them, a long run in an imported
// file is tried again from each of its characters, which takes seconds.
const CARD_FRAGMENT = /(?<!\*)\*+\d+/g;
const LONG_DIGITS = /\d{4,}/;
const PUNCTUATION_ONLY = /^[^\p{L}\p{N}]+$/u;
const TRAILING_JUNK = /(?<![.…&\s-])[.…&\s-]+$/;

/**
 * @param {string} s
 * @returns {string}
 */
function collapse(s) {
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Text without a final foreign amount after a tab. An amount with nothing before it stays.
 * @param {string} s
 * @returns {string}
 */
function withoutForeignAmount(s) {
  const text = s.trimEnd();
  const tab = text.lastIndexOf('\t');
  if (tab === -1 || !FOREIGN_AMOUNT.test(text.slice(tab + 1).trim())) return s;
  const before = text.slice(0, tab);
  return before.trim() === '' ? s : before;
}

/**
 * Turn a raw description into a stable bucket key.
 * @param {string} rawText
 * @param {string | null} [rawType] Transaction type column, used only when nothing else is left.
 * @returns {string}
 */
export function normalise(rawText, rawType) {
  // 1. Drop a final amount after a tab, while the tab is still there.
  let s = withoutForeignAmount(String(rawText ?? ''));

  // 2. Upper-case, collapse whitespace.
  s = collapse(s.toUpperCase());

  // 3. Strip prefixes repeatedly.
  for (let changed = true; changed; ) {
    changed = false;
    for (const p of PREFIXES) {
      if (s.startsWith(p)) {
        s = s.slice(p.length).trimStart();
        changed = true;
      }
    }
  }

  // 4. Trailing * reference token.
  s = s.replace(TRAILING_REF, '');

  // 5. Dates, sort codes, card fragments; then drop long-digit and punctuation-only pieces.
  for (const re of DATE_PATTERNS) s = s.replace(re, ' ');
  s = s.replace(SORT_CODE, ' ').replace(CARD_FRAGMENT, ' ');
  s = s
    .split(/[\s-]+/)
    .filter((piece) => piece !== '' && !LONG_DIGITS.test(piece) && !PUNCTUATION_ONLY.test(piece))
    .join(' ');

  // 6. Trim trailing punctuation.
  s = s.replace(TRAILING_JUNK, '');

  // 7. Fall back to the type.
  if (s === '') {
    const t = typeof rawType === 'string' ? rawType.trim().toUpperCase() : '';
    return t === '' ? '(NO DESCRIPTION)' : `${t} (NO DESCRIPTION)`;
  }
  return s;
}
