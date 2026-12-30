// Each month: one grid of month cells, a row per account, shared by the opened category on
// Typical month, the categorise card and the category explorer. A month with a total is a toggle
// button; the caller keeps which one is pressed and what pressing it shows.

import { h } from '../dom.js';
import { formatMonth } from '../dates.js';
import { formatWhole } from '../money.js';
import { barShares } from '../month-bars.js';

/** The tallest bar, in rem. */
const BAR_REM = 3;

/** @typedef {{month: string, accountId: string}} PressedMonth */
/**
 * total null: not covered. partial: the account covers the month only in part (the explorer only).
 * against: the total is absolute (the categorise card's), and this month's money went this way,
 * unlike most of the account's.
 * @typedef {{month: string, total: number|null, unusual?: boolean, partial?: boolean, against?: 'in'|'out'}} GridCell
 */

/**
 * The section's grid. With several accounts, each account's cells follow a label from `label`.
 * Ids and focus keys start with `prefix`; the cells of a single account are labelled by the
 * section heading, whose id is `${prefix}-each-month`. The bars share one scale.
 * @param {{prefix: string, series: {accountId: string, cells: GridCell[]}[], label: (accountId: string) => string,
 *   currency: string, money: (minor: number) => string, pressed: PressedMonth|null, onToggle: (next: PressedMonth|null) => void}} o
 * @returns {HTMLElement}
 */
export function monthGrid(o) {
  const several = o.series.length > 1;
  const shares = barShares(o.series);
  // One grid for every account, so a month's cells line up down the page. Every account has a
  // cell for each month in the window; the CSS reads the column count from data-months.
  return h('div', { class: 'month-grid', 'data-months': String(o.series[0]?.cells.length ?? 0) },
    ...o.series.flatMap((a, row) => {
      const labelId = several ? `${o.prefix}-account-${a.accountId}` : `${o.prefix}-each-month`;
      const cells = h('div', { class: 'month-cells', role: 'group', 'aria-labelledby': labelId }, ...a.cells.map((c, i) => {
        const [name, year] = formatMonth(c.month).split(' ');
        // The year shows once, and again when it changes.
        const when = h('span', { class: 'when', 'aria-hidden': 'true' }, name,
          h('span', { class: 'year' }, i === 0 || c.month.endsWith('-01') ? year : ''));
        if (c.total === null) {
          return h('span', { class: 'uncovered' },
            h('span', { class: 'visually-hidden' }, `${name} ${year} `), h('span', { class: 'gap' }, 'Not covered'), when);
        }
        const on = o.pressed?.month === c.month && o.pressed.accountId === a.accountId;
        const share = shares[row][i];
        const bar = h('span', { class: `month-bar${share === null ? ' stub' : ''}`, 'aria-hidden': 'true' });
        if (share !== null) bar.style.height = `${share * BAR_REM}rem`;
        const exact = o.money(c.total);
        const way = c.against ? `, money ${c.against}` : '';
        const note = c.unusual ? ', unusual' : c.partial ? ', part covered' : '';
        return h('button', {
          type: 'button', class: `month${c.unusual ? ' unusual' : c.partial ? ' partial' : ''}`, 'aria-pressed': String(on),
          'data-focus-key': `${o.prefix}-month-${a.accountId}-${c.month}`,
          // Too many bars for the window scroll sideways, and Tab alone leaves the exact amount cut off.
          onFocus: (/** @type {Event} */ e) => {
            const el = /** @type {HTMLElement} */ (e.currentTarget);
            if (el.matches(':focus-visible')) el.scrollIntoView({ block: 'nearest', inline: 'center' });
          },
          onClick: () => o.onToggle(on ? null : { month: c.month, accountId: a.accountId }),
        },
        h('span', { class: 'visually-hidden' }, `${name} ${year} ${exact}${way}${note}`),
        c.partial ? h('span', { class: 'part', 'aria-hidden': 'true' }, 'part') : null,
        h('span', { class: 'amount', 'aria-hidden': 'true' },
          h('span', { class: 'whole' }, formatWhole(c.total, o.currency)), h('span', { class: 'exact' }, exact)),
        bar, when);
      }));
      if (!several) return [cells];
      return [h('p', { id: labelId, class: 'account-share' }, o.label(a.accountId)), cells];
    }));
}
