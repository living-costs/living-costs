// How tall each month's bar is, on one scale for every account shown together.

/**
 * For each cell, 0 to 1 of the largest bar, or null for no bar: a month not covered, or one whose
 * total runs the other way, such as a refund. The main direction is the sign with the larger total
 * over all the cells, so one large refund doesn't take the bars from many ordinary months.
 * @param {{cells: {total: number|null}[]}[]} series
 * @returns {(number|null)[][]}
 */
export function barShares(series) {
  const totals = series.flatMap((a) => a.cells.map((c) => c.total ?? 0));
  const sign = totals.reduce((sum, t) => sum + t, 0) < 0 ? -1 : 1;
  const largest = Math.max(1, ...totals.map((t) => t * sign));
  return series.map((a) => a.cells.map(({ total }) => {
    if (total === null || total * sign < 0) return null;
    return Math.abs(total) / largest;
  }));
}
