// Text for pasting into a spreadsheet: tab-separated, one line per row. No DOM.

/** @import {Row} from './typical.js' */
import { currencyExponent, decimalString } from './money.js';
import { cmp, compareNames } from './order.js';

/**
 * A name as one spreadsheet cell, always read as text. Tabs and line breaks would split it, a
 * leading =, +, - or @ would make it a formula, and a leading " would open a quoted cell that
 * runs on into the rows below.
 * @param {string} name
 * @returns {string}
 */
function textCell(name) {
  const text = name.replace(/[\t\n\v\f\r\u2028\u2029]+/g, ' ').trim();
  if (/^[=+\-@]/.test(text)) return `'${text}`;
  return text.startsWith('"') ? `"${text.replaceAll('"', '""')}"` : text;
}

/**
 * Category and Per month for each row, under a header, in name order. Amounts are plain decimals.
 * Rows that are only in the compared month have no typical figure, so they are left out.
 * @param {Row[]} rows
 * @param {string} currency
 * @returns {{text: string, count: number}} count: the categories, without the header
 */
export function spreadsheetText(rows, currency) {
  const exponent = currencyExponent(currency);
  const kept = rows.filter((r) => !r.monthOnly)
    .sort((a, b) => compareNames(a.name, b.name) || cmp(a.categoryId, b.categoryId));
  const lines = kept.map((r) => `${textCell(r.name)}\t${r.perMonth < 0 ? '-' : ''}${decimalString(r.perMonth, exponent)}`);
  return { text: ['Category\tPer month', ...lines].join('\n'), count: kept.length };
}
