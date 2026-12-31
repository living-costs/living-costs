// Each month: one grid of month cells, a row per account, shared by the opened category on
// Typical month, the categorise card and the category explorer. A month with a total is a toggle
// button; the caller keeps which one is pressed and what pressing it shows.

import { h } from '../dom.js';
import { formatMonth } from '../dates.js';
import { formatWhole } from '../money.js';
import { barScale, barShares } from '../month-bars.js';

/** @type {Record<Unusual, string>} */
const MARKS = { high: 'High', low: 'Low' };

/** The tallest bar, in rem. */
const BAR_REM = 3;

/** @import {Unusual} from '../typical.js' */
/** @typedef {{month: string, accountId: string}} PressedMonth */
/**
 * total null: not covered. partial: the account covers the month only in part. outside: it has
 * something in a month no statement covers (both the explorer only).
 * against: the total is absolute (the categorise card's), and this month's money went this way,
 * unlike most of the account's.
 * @typedef {{month: string, total: number|null, unusual?: Unusual|null, partial?: boolean, outside?: true, against?: 'in'|'out'}} GridCell
 */

/**
 * The section's grid. With several accounts, each account's cells follow a label from `label`.
 * Ids and focus keys start with `prefix`; the cells of a single account are labelled by the
 * section heading, whose id is `${prefix}-each-month`. The bars share one scale.
 * A series with `usual`, its typical month, has a faint line at that height.
 * @param {{prefix: string, series: {accountId: string, cells: GridCell[], usual?: number}[], label: (accountId: string) => string,
 *   currency: string, money: (minor: number) => string, pressed: PressedMonth|null, onToggle: (next: PressedMonth|null) => void}} o
 * @returns {HTMLElement}
 */
export function monthGrid(o) {
  const several = o.series.length > 1;
  const shares = barShares(o.series);
  const scale = barScale(o.series);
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
        const note = c.unusual ? `, unusually ${c.unusual}` : c.partial ? ', part covered' : c.outside ? ', outside statements' : '';
        const word = c.partial ? 'part' : c.outside ? 'outside' : null;
        return h('button', {
          type: 'button', class: `month${c.unusual ? ' unusual' : word ? ' partial' : ''}`, 'aria-pressed': String(on),
          'data-focus-key': `${o.prefix}-month-${a.accountId}-${c.month}`,
          // Too many bars for the window scroll sideways, and Tab alone leaves the exact amount cut off.
          onFocus: (/** @type {Event} */ e) => {
            const el = /** @type {HTMLElement} */ (e.currentTarget);
            if (el.matches(':focus-visible')) el.scrollIntoView({ block: 'nearest', inline: 'center' });
          },
          onClick: () => o.onToggle(on ? null : { month: c.month, accountId: a.accountId }),
        },
        h('span', { class: 'visually-hidden' }, `${name} ${year} ${exact}${way}${note}`),
        word ? h('span', { class: 'part', 'aria-hidden': 'true' }, word) : null,
        c.unusual ? h('span', { class: 'mark', 'aria-hidden': 'true' }, MARKS[c.unusual]) : null,
        h('span', { class: 'amount', 'aria-hidden': 'true' },
          h('span', { class: 'whole' }, formatWhole(c.total, o.currency)), h('span', { class: 'exact' }, exact)),
        bar, when);
      }));
      const bars = a.usual === undefined ? cells : withUsual(cells, a.usual / scale, `Usual ${formatWhole(a.usual, o.currency)}`);
      if (!several) return [bars];
      return [h('p', { id: labelId, class: 'account-share' }, o.label(a.accountId)), bars];
    }));
}

/**
 * The cells with a dashed line behind them at `share` of the tallest bar, and its label after the
 * last month. Hidden from screen readers: the text above the bars says the same figure.
 * @param {HTMLElement} cells
 * @param {number} share
 * @param {string} text
 * @returns {HTMLElement}
 */
function withUsual(cells, share, text) {
  const line = h('span', { class: 'usual-line', 'aria-hidden': 'true' });
  const label = h('span', { class: 'usual-label', 'aria-hidden': 'true' }, text);
  for (const el of [line, label]) el.style.setProperty('--usual', `${share * BAR_REM}rem`);
  return h('div', { class: 'month-row' }, line, cells, label);
}
