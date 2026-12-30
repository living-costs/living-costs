// How tall each month's bar is, on one scale for every account shown together.

/**
 * For each cell, 0 to 1 of the largest bar, or null for no bar: a month not covered, or one whose
 * money goes the other way, such as a refund. That is either marked (`against`), where totals are
 * absolute, or a total against its account's main direction: the sign with the larger total over
 * the account, so one large refund doesn't take the bars from many ordinary months.
 * @param {{cells: {total: number|null, against?: 'in'|'out'}[]}[]} series
 * @returns {(number|null)[][]}
 */
export function barShares(series) {
  const heights = series.map((a) => {
    const sign = a.cells.reduce((sum, c) => sum + (c.total ?? 0), 0) < 0 ? -1 : 1;
    return a.cells.map(({ total, against }) => (total === null || against || total * sign < 0 ? null : Math.abs(total)));
  });
  const largest = Math.max(1, ...heights.flat().map((x) => x ?? 0));
  return heights.map((cells) => cells.map((x) => (x === null ? null : x / largest)));
}
