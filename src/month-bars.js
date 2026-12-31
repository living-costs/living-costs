// How tall each month's bar is, on one scale for every account shown together.

/** @typedef {{cells: {total: number|null, against?: 'in'|'out'}[]}[]} Series */

/**
 * For each cell, 0 to 1 of the largest bar, or null for no bar: a month not covered, or one whose
 * money goes the other way, such as a refund. That is either marked (`against`), where totals are
 * absolute, or a total against its account's main direction (mainDirection).
 * @param {Series} series
 * @returns {(number|null)[][]}
 */
export function barShares(series) {
  const largest = barScale(series);
  return barTotals(series).map((cells) => cells.map((x) => (x === null ? null : x / largest)));
}

/**
 * The total that fills a whole bar.
 * @param {Series} series
 * @returns {number} at least 1
 */
export function barScale(series) {
  return Math.max(1, ...barTotals(series).flat().map((x) => x ?? 0));
}

/**
 * Which way an account's money mostly goes: the sign most of its non-zero month totals have, so
 * one large refund doesn't outweigh many ordinary months. The sum of them all decides a tie.
 * @param {number[]} totals signed, one per month
 * @returns {-1|0|1} 0 when nothing decides it
 */
export function mainDirection(totals) {
  const months = totals.reduce((n, x) => n + Math.sign(x), 0);
  return /** @type {-1|0|1} */ (Math.sign(months || totals.reduce((sum, x) => sum + x, 0)));
}

/**
 * Each cell's total as its bar shows it, or null for no bar.
 * @param {Series} series
 * @returns {(number|null)[][]}
 */
function barTotals(series) {
  return series.map((a) => {
    const sign = mainDirection(a.cells.flatMap((c) => c.total ?? [])) || 1;
    return a.cells.map(({ total, against }) => (total === null || against || total * sign < 0 ? null : Math.abs(total)));
  });
}
