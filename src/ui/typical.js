// Typical month screen: the window, stale-account notices, the summary, one table each for regular
// spending, income, contributions and savings, and the one-offs list. The summary sits beside the
// tables and stays in view, or above them while a month is compared.
// Every figure comes from typicalMonth; this only lays it out. A category name opens that
// category's view (category-view.js) in place of the tables, and one-offs, uncategorised and
// ignored on the summary open their buckets and transactions (part-view.js).

/** @import {App} from '../main.js' */
/** @import {Row, TypicalMonth, PartName} from '../typical.js' */
/** @import {MonthRange} from '../coverage.js' */
/** @import {State} from '../types.js' */
import { h } from '../dom.js';
import { shownText } from '../bucket-name.js';
import { typicalMonth, settleChoices } from '../typical.js';
import { completeMonths } from '../coverage.js';
import { formatMoney } from '../money.js';
import { spreadsheetText } from '../spreadsheet.js';
import { formatDate, formatMonth } from '../dates.js';
import { help, plural, focusKey, keyed, selectBox } from './form.js';
import { renderCategoryView, reset as resetCategoryView } from './category-view.js';
import { renderPartView } from './part-view.js';
import { reset as resetExplorer } from './category-explorer.js';
import { showing, back } from './subview.js';

/** Screen state that is not saved. It survives redraws; reset() clears it. */
const ui = {
  /** @type {string|null} the category opened from a table */
  openId: null,
  /** @type {PartName|null} the part of Remaining opened from the summary */
  openPart: null,
  /** @type {MonthRange|null} the chosen window, or null for the latest months */
  range: null,
  /** @type {string|null} the month compared against the window (YYYY-MM) */
  compare: null,
  /** @type {Set<string>} the categories ticked, whose total the summary adds as its last line */
  ticked: new Set(),
  /** whether "What is 'not accounted for'?" is folded out */
  whyOpen: false,
};

/**
 * Entering the screen from the nav shows the tables, not a category opened earlier. Redraws
 * after a store change do not call this, so they stay in the category.
 */
export function reset() {
  ui.openId = null;
  ui.openPart = null;
  resetCategoryView();
  resetExplorer();
}

/** @param {string} id */
const openKey = (id) => `typical-open-${id}`;
/** @param {string} id */
const tickKey = (id) => `typical-tick-${id}`;

/**
 * @param {HTMLElement} root
 * @param {App} app
 * @returns {void}
 */
export function render(root, app) {
  const state = app.store.state;
  const heading = h('h2', { tabindex: '-1', class: 'visually-hidden' }, 'Typical month');
  const openId = ui.openId;
  if (openId) {
    root.append(heading);
    // Browser back closes the view too, so closing resets it here, not only in its Back button.
    showing(() => {
      ui.openId = null;
      resetCategoryView();
      app.rerender();
      // The category may have left the tables, then its heading is the place to land.
      if (keyed(openKey(openId))) focusKey(openKey(openId));
      else root.querySelector('h2')?.focus();
    });
    renderCategoryView(root, app, openId, back, ui.range);
    return;
  }
  const openPart = ui.openPart;
  if (openPart) {
    root.append(heading);
    showing(() => {
      ui.openPart = null;
      resetExplorer();
      app.rerender();
      if (keyed(`typical-part-${openPart}`)) focusKey(`typical-part-${openPart}`);
      else root.querySelector('h2')?.focus();
    });
    renderPartView(root, app, openPart, ui.range, back);
    return;
  }
  if (state.transactions.length === 0) {
    root.append(heading,
      h('p', null, 'Nothing to show yet. Add your statements on the Accounts screen first.'),
      h('div', { class: 'actions' }, h('button', { type: 'button', onClick: () => app.navigate('accounts') }, 'Go to Accounts')));
    return;
  }
  Object.assign(ui, settleChoices(completeMonths(state, app.tuning), ui));
  const tm = typicalMonth(state, app.tuning, ui);
  if ('mixedCurrencies' in tm) {
    root.append(heading, h('p', null,
      `Your accounts use more than one currency (${tm.currencies.join(', ')}). They aren't added together.`));
    return;
  }
  /** @param {number} minor */
  const money = (minor) => formatMoney(minor, tm.currency);

  const complete = tm.complete ? completeMonths(state, app.tuning) : [];
  root.append(h('div', { class: 'titlebar' },
    h('hgroup', null, heading, h('p', { id: 'typical-window' }, windowText(tm))),
    tm.complete ? h('div', { class: 'typical-controls' }, windowControls(tm, app, complete), compareControls(app, complete)) : null));
  const n = tm.months.length;
  if (tm.isDefault && tm.complete && n < app.tuning.windowMonths) {
    root.append(h('p', null, `Only ${plural(n, 'complete month', 'complete months')} so far. Yearly figures are scaled to 12 months.`));
  }
  for (const account of tm.stale) {
    const last = lastCovered(state, account.id);
    root.append(h('p', { class: 'banner' },
      `${account.name} has no statements after ${formatDate(last)}. Its spending there isn't included.`));
  }

  const cmp = tm.compare;
  if (cmp) for (const account of cmp.missing) {
    root.append(h('p', { class: 'banner' },
      `${formatMonth(cmp.month)} has no complete statement for ${account.name}. Its spending that month isn't included.`));
  }

  /** @param {PartName} part */
  const onOpenPart = (part) => {
    ui.openPart = part;
    ui.openId = null;
    app.rerender();
    focusKey('explore-heading');
  };
  // Every tick goes, including any on a category this window doesn't show.
  const onUntick = () => {
    ui.ticked.clear();
    redrawInPlace(app);
    focusKey('typical-ticked-hint');
  };
  const details = h('div', { class: 'typical-details' });
  root.append(h('div', { class: cmp ? 'typical-layout comparing' : 'typical-layout' },
    summaryList(tm, money, ui.ticked, onOpenPart, onUntick), details));

  /** @param {string} id */
  const onOpen = (id) => {
    ui.openId = id;
    ui.openPart = null;
    app.rerender();
    focusKey('category-heading');
  };
  /** @param {string} id @param {boolean} on */
  const onTick = (id, on) => {
    if (on) ui.ticked.add(id); else ui.ticked.delete(id);
    redrawInPlace(app);
  };
  const tables = [
    rowsTable('typical-living', 'Regular spending', tm.spend, money, onOpen, onTick, cmp?.month,
      copyControls(tm.spend, tm.currency, app.tuning.copiedMessageSeconds)),
    rowsTable('typical-income', 'Income', tm.income, money, onOpen, onTick, cmp?.month),
    rowsTable('typical-contributions', 'Contributions', tm.contribution, money, onOpen, onTick, cmp?.month),
    rowsTable('typical-savings', 'Savings', tm.saving, money, onOpen, onTick, cmp?.month),
  ];
  for (const part of tables) if (part) details.append(part);
  alignColumns([...root.querySelectorAll('table.typical')]);
  if (cmp) details.append(help('Annual categories use the typical figure in the month too, so a yearly bill doesn\'t skew it.'));
  const oneOffs = oneOffList(state, tm, money, app.tuning.keepCapitals);
  if (oneOffs) details.append(oneOffs);
}

/**
 * Redraw, keeping the summary card's own scroll: the redraw makes a new card.
 * @param {App} app
 * @returns {void}
 */
function redrawInPlace(app) {
  const scrolled = document.querySelector('.summary-panel')?.scrollTop ?? 0;
  app.rerender();
  const panel = document.querySelector('.summary-panel');
  if (panel) panel.scrollTop = scrolled;
}

/**
 * Give each column the width of its widest cell across the tables, so Regular spending, Income and
 * Contributions line up. Cells don't wrap, so the screen (in the document while it renders) can
 * measure them here. The last column, the bars, has no width of its own
 * and takes what is left of the card. Widths are set through the CSSOM, which the CSP's
 * style-src allows.
 * @param {Element[]} tables all with the same columns
 * @returns {void}
 */
function alignColumns(tables) {
  const heads = tables.map((t) => [.../** @type {HTMLTableElement} */ (t).tHead?.rows[0].cells ?? []]);
  /** @type {number[]} */
  const widest = [];
  for (const cells of heads) cells.forEach((c, i) => { widest[i] = Math.max(widest[i] ?? 0, c.getBoundingClientRect().width); });
  for (const cells of heads) cells.slice(0, -1).forEach((c, i) => { c.style.width = `${Math.ceil(widest[i])}px`; });
  for (const t of tables) t.classList.add('aligned');
}

/**
 * "Compare with [month]": No month, then the complete months, oldest first.
 * @param {App} app
 * @param {string[]} complete complete months, oldest first
 * @returns {HTMLElement}
 */
function compareControls(app, complete) {
  const select = /** @type {HTMLSelectElement} */ (h('select', {
    id: 'typical-compare', 'data-focus-key': 'typical-compare',
    onChange: () => { ui.compare = select.value || null; app.rerender(); },
  }, h('option', { value: '', selected: ui.compare === null }, 'No month'),
  ...complete.map((m) => h('option', { value: m, selected: m === ui.compare }, formatMonth(m)))));
  return h('div', { class: 'control-group' }, h('label', { for: 'typical-compare' }, 'Compare with'), selectBox(select));
}

/**
 * "same", "£x less" or "£x more" for a difference of month minus typical.
 * @param {number} diff
 * @param {(minor: number) => string} money
 * @returns {string}
 */
export function changeText(diff, money) {
  if (diff === 0) return 'same';
  return diff < 0 ? `${money(-diff)} less` : `${money(diff)} more`;
}

/** @param {number} diff */
const changeClass = (diff) => (diff === 0 ? 'num same' : 'num change');

/**
 * "From [month] to [month]", and a button back to the latest months once a window is chosen.
 * @param {TypicalMonth} tm
 * @param {App} app
 * @param {string[]} complete complete months, oldest first
 * @returns {HTMLElement}
 */
function windowControls(tm, app, complete) {
  const from = tm.months[0];
  const to = tm.months[tm.months.length - 1];
  /**
   * @param {string} key
   * @param {string[]} months
   * @param {string} selected
   * @param {(m: string) => void} onPick
   */
  const picker = (key, months, selected, onPick) => {
    const select = /** @type {HTMLSelectElement} */ (h('select', {
      id: key, 'data-focus-key': key, onChange: () => onPick(select.value),
    }, ...months.map((m) => h('option', { value: m, selected: m === selected }, formatMonth(m)))));
    return selectBox(select);
  };
  /** @param {string} a @param {string} b */
  const choose = (a, b) => { ui.range = { from: a, to: b }; app.rerender(); };
  return h('div', { class: 'control-group' },
    h('label', { for: 'typical-from' }, 'From'),
    picker('typical-from', complete.filter((m) => m <= to), from, (m) => choose(m, to)),
    h('label', { for: 'typical-to' }, 'to'),
    picker('typical-to', complete.filter((m) => m >= from), to, (m) => choose(from, m)),
    tm.isDefault ? null : h('button', {
      type: 'button', class: 'secondary', 'data-focus-key': 'typical-latest',
      onClick: () => { ui.range = null; app.rerender(); focusKey('typical-from'); },
    }, `Latest ${app.tuning.windowMonths} months`));
}

/**
 * "12 complete months"; the pickers beside it say which. With no complete month yet there are no
 * pickers, and the figures use every month that has transactions, so it names them.
 * @param {TypicalMonth} tm
 * @returns {string}
 */
function windowText(tm) {
  const n = tm.months.length;
  if (tm.complete) return plural(n, 'complete month', 'complete months');
  const first = formatMonth(tm.months[0]);
  const last = formatMonth(tm.months[n - 1]);
  const span = first === last ? first : `${first} to ${last}`;
  return `No complete months yet. These figures use every month with transactions, ${span}.`;
}

/**
 * The last date any of the account's statements covers.
 * @param {State} state
 * @param {string} accountId
 * @returns {string} ISO date
 */
function lastCovered(state, accountId) {
  return state.batches.filter((b) => b.accountId === accountId)
    .reduce((m, b) => (b.coversTo > m ? b.coversTo : m), '');
}

/** What "not accounted for" holds, folded away at the foot of the summary card. */
const UNACCOUNTED_HELP = "The gap between a typical month and your actual months, and money in accounts you don't track.";

/**
 * The summary card: Income, Regular spending and Remaining, then Remaining's parts, then Ticked
 * as a second total of its own. With contributions, Regular spending is followed by "Contributions
 * from others", as a minus amount, and "Your share". Remaining's parts are always there: Saved,
 * One-offs, Uncategorised and Ignored, each a dash when it has no transactions, then "Not
 * accounted for", explained at the foot of the card. Ticked is always there: the plain sum of the ticked rows shown in
 * the tables, whichever table they are in, with their names and Untick all below; with nothing
 * ticked, a dash and a hint. Comparing a month turns the list into a table with the month and Change.
 * @param {TypicalMonth} tm
 * @param {(minor: number) => string} money
 * @param {Set<string>} ticked
 * @param {(part: PartName) => void} onOpenPart
 * @param {() => void} onUntick
 * @returns {HTMLElement}
 */
function summaryList(tm, money, ticked, onOpenPart, onUntick) {
  const t = tm.totals;
  const c = tm.compare?.totals;
  /** @typedef {{label:string, typical:number|null, month:number|null, cls?:string, part?:PartName, minus?:boolean}} Line
   *   minus: shown as a minus amount, though more of it still reads as more */
  /** @type {Line[]} */
  const lines = [{ label: 'Income', typical: t.income, month: c?.income ?? 0 },
    { label: 'Regular spending', typical: t.living, month: c?.living ?? 0 }];
  if (tm.contribution.length > 0) {
    lines.push({ label: 'Contributions from others', typical: t.contributions, month: c?.contributions ?? 0, minus: true, cls: 'sub' },
      { label: 'Your share', typical: t.share, month: c?.share ?? 0, cls: 'sub' });
  }
  lines.push({ label: 'Remaining', typical: t.remaining, month: c?.remaining ?? 0, cls: 'rule' },
    { label: 'Saved', typical: t.saved, month: c?.saved ?? null, cls: 'sub' },
    { label: 'One-offs', part: 'oneOffs', typical: t.oneOffs, month: c?.oneOffs ?? null, cls: 'sub' },
    { label: 'Uncategorised', part: 'uncategorised', typical: t.uncategorised, month: c?.uncategorised ?? null, cls: 'sub' },
    { label: 'Ignored', part: 'ignored', typical: t.ignored, month: c?.ignored ?? null, cls: 'sub' },
    { label: 'Not accounted for', typical: t.unaccounted, month: c?.unaccounted ?? 0, cls: 'sub' });

  const tickedRows = [...tm.spend, ...tm.income, ...tm.contribution, ...tm.saving].filter((r) => ticked.has(r.categoryId));
  const any = tickedRows.length > 0;
  const tickedLabel = any ? `Ticked (${plural(tickedRows.length, 'category', 'categories')})` : 'Ticked';
  const tickedTypical = tickedRows.reduce((sum, r) => sum + r.perMonth, 0);
  const tickedMonth = tickedRows.reduce((sum, r) => sum + (r.month ?? 0), 0);
  /** A dash, read as "none": nothing ticked, or a part with no transactions. */
  const none = () => [h('span', { 'aria-hidden': 'true' }, '—'), h('span', { class: 'visually-hidden' }, 'none')];
  /**
   * Subtracted from 0, not negated, so none is 0 and not -0, which would show as -£0.00.
   * @param {Line} line @param {number|null} minor
   */
  const figure = (line, minor) => (minor === null ? none() : [money(line.minus ? 0 - minor : minor)]);
  /** @param {Line} line the label, a button when it opens a part */
  const name = (line) => {
    const { part } = line;
    return part && line.typical !== null
      ? h('button', { type: 'button', class: 'link name', 'data-focus-key': `typical-part-${part}`, onClick: () => onOpenPart(part) },
        line.label, h('span', { 'aria-hidden': 'true' }, ' ›'))
      : line.label;
  };
  const which = any
    ? h('p', { class: 'ticked-which' }, tickedRows.map((r) => r.name).join(', '), ' ',
      h('button', { type: 'button', class: 'link', 'data-focus-key': 'typical-untick', onClick: onUntick }, 'Untick all'))
    // Untick all goes when it is pressed, and focus lands here.
    : h('p', { class: 'ticked-which', tabindex: '-1', 'data-focus-key': 'typical-ticked-hint' }, 'Tick categories to add them up here.');

  /** @type {HTMLElement} */
  let body;
  if (tm.compare) {
    /**
     * A part with no transactions in either counts as 0 against the other; with none in both, a dash.
     * @param {number|null} typical @param {number|null} month
     */
    const change = (typical, month) => (typical === null && month === null
      ? h('td', { class: 'num same' }, ...none())
      : h('td', { class: changeClass((month ?? 0) - (typical ?? 0)) }, changeText((month ?? 0) - (typical ?? 0), money)));
    body = h('div', { class: 'scroll summary-scroll', tabindex: '0', role: 'region', 'aria-label': 'Summary per month' }, h('table', { class: 'summary-compare', 'aria-label': 'Summary per month' },
      h('thead', null, h('tr', null, h('td'), h('th', { scope: 'col', class: 'num' }, 'Typical'),
        h('th', { scope: 'col', class: 'num' }, formatMonth(tm.compare.month)), h('th', { scope: 'col', class: 'num' }, 'Change'))),
      h('tbody', null,
        ...lines.map((line) => h('tr', { class: line.cls },
          h('th', { scope: 'row' }, name(line)),
          h('td', { class: 'num' }, ...figure(line, line.typical)),
          h('td', { class: 'num' }, ...figure(line, line.month)),
          change(line.typical, line.month))),
        h('tr', { class: 'ticked' },
          h('th', { scope: 'row' }, tickedLabel),
          ...(any
            ? [h('td', { class: 'num' }, money(tickedTypical)), h('td', { class: 'num' }, money(tickedMonth)),
              h('td', { class: changeClass(tickedMonth - tickedTypical) }, changeText(tickedMonth - tickedTypical, money))]
            : [h('td', { class: 'num same' }, ...none()), h('td', { class: 'num same' }, ...none()), h('td', { class: 'num same' }, ...none())])))));
  } else {
    body = h('dl', { class: 'summary', 'aria-label': 'Summary per month' },
      ...lines.flatMap((line) => [h('dt', { class: line.cls }, name(line)), h('dd', { class: line.cls }, ...figure(line, line.typical))]),
      h('dt', { class: 'ticked' }, tickedLabel),
      h('dd', { class: 'ticked' }, ...(any ? [money(tickedTypical)] : none())));
  }
  return h('div', { class: 'summary-panel' }, h('p', { class: 'summary-cap' }, 'Per month'), body, which,
    h('details', {
      open: ui.whyOpen,
      onToggle: (/** @type {Event} */ e) => { ui.whyOpen = /** @type {HTMLDetailsElement} */ (e.target).open; },
    }, h('summary', null, "What is 'not accounted for'?"), help(UNACCOUNTED_HELP)));
}

/**
 * The line under a category's name: Fixed, Annual, or "Variable, £a–£b" with its typical range,
 * one amount when both ends are the same.
 * @param {Row} r
 * @param {(minor: number) => string} money
 * @returns {string}
 */
export function typeText(r, money) {
  if (r.budgetType === 'fixed') return 'Fixed';
  if (r.budgetType === 'annual') return 'Annual';
  if (!r.range) return 'Variable';
  const [low, high] = r.range;
  return `Variable, ${money(low)}${high === low ? '' : `–${money(high)}`}`;
}

/**
 * "Copy for a spreadsheet", and a status that says how the last copy went. "Copied" goes after
 * `seconds`; a failure stays until the next copy or redraw.
 * Nothing when there is nothing to copy.
 * @param {Row[]} rows
 * @param {string} currency
 * @param {number} seconds
 * @returns {HTMLElement|null}
 */
function copyControls(rows, currency, seconds) {
  const { text, count } = spreadsheetText(rows, currency);
  if (count === 0) return null;
  const status = h('p', { role: 'status' });
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let hide;
  const copy = async () => {
    clearTimeout(hide);
    status.textContent = ''; // so a repeated message is announced again
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = `Copied ${plural(count, 'category', 'categories')}.`;
      clearTimeout(hide); // a second quick click may have finished first
      hide = setTimeout(() => { status.textContent = ''; }, seconds * 1000);
    } catch {
      status.textContent = "Couldn't copy. Your browser blocked access to the clipboard.";
    }
  };
  return h('div', { class: 'heading-actions' },
    h('button', { type: 'button', class: 'secondary', 'data-focus-key': 'typical-copy', onClick: copy }, 'Copy for a spreadsheet'),
    status);
}

/**
 * One table of rows with a decorative bar sized against the largest row. Nothing when empty.
 * Each row starts with a tick box, and each category name is a button that opens it.
 * @param {string} id the heading's id
 * @param {string} title
 * @param {Row[]} rows largest first
 * @param {(minor: number) => string} money
 * @param {(categoryId: string) => void} onOpen
 * @param {(categoryId: string, on: boolean) => void} onTick
 * @param {string} [month] the compared month (YYYY-MM): adds its column, Change and a second bar
 * @param {HTMLElement|null} [beside] controls on the heading's line
 * @returns {HTMLElement|null}
 */
function rowsTable(id, title, rows, money, onOpen, onTick, month, beside) {
  if (rows.length === 0) return null;
  const largest = Math.max(0, ...rows.flatMap((r) => (month ? [r.perMonth, r.month ?? 0] : [r.perMonth])));
  const label = month ? formatMonth(month) : '';
  const heading = h('h3', { id }, title);
  return h('section', { class: 'card', 'aria-labelledby': id },
    beside ? h('div', { class: 'view-heading' }, heading, beside) : heading,
    month ? h('p', { class: 'bar-key', 'aria-hidden': 'true' },
      h('span', { class: 'key' }, h('span', { class: 'bar' }), 'Typical'),
      h('span', { class: 'key' }, h('span', { class: 'bar month' }), label)) : null,
    h('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-labelledby': id },
      h('table', { class: 'typical', 'aria-labelledby': id },
        h('thead', null, h('tr', null,
          h('th', { scope: 'col' }, h('span', { class: 'visually-hidden' }, 'Tick')),
          h('th', { scope: 'col' }, 'Category'),
          ...(month
            ? [h('th', { scope: 'col', class: 'num' }, 'Typical'), h('th', { scope: 'col', class: 'num' }, label),
              h('th', { scope: 'col', class: 'num' }, 'Change')]
            : [h('th', { scope: 'col', class: 'num' }, 'Per month'), h('th', { scope: 'col', class: 'num' }, 'Per year')]),
          h('th', { scope: 'col' }, h('span', { class: 'visually-hidden' }, 'Share of largest')))),
        h('tbody', null, ...rows.map((r) => h('tr', null,
          h('td', { class: 'tick' }, h('input', {
            type: 'checkbox', class: 'select', checked: ui.ticked.has(r.categoryId), 'aria-label': `Tick ${r.name}`,
            'data-focus-key': tickKey(r.categoryId),
            onChange: (/** @type {Event} */ e) => onTick(r.categoryId, /** @type {HTMLInputElement} */ (e.target).checked),
          })),
          h('th', { scope: 'row' }, r.monthOnly || r.accountId ? r.name : h('button', {
            type: 'button', class: 'link name', 'data-focus-key': openKey(r.categoryId),
            onClick: () => onOpen(r.categoryId),
          }, r.name), h('span', { class: 'detail' }, typeText(r, money))),
          ...(month
            ? [h('td', { class: 'num' }, money(r.perMonth)), h('td', { class: 'num' }, money(r.month ?? 0)),
              h('td', { class: changeClass((r.month ?? 0) - r.perMonth) }, changeText((r.month ?? 0) - r.perMonth, money))]
            : [h('td', { class: 'num' }, money(r.perMonth)), h('td', { class: 'num' }, money(r.perYear))]),
          h('td', { class: 'bar-cell' }, month
            ? h('div', { class: 'bars', 'aria-hidden': 'true' }, bar(r.perMonth, largest), bar(r.month ?? 0, largest, 'month'))
            : bar(r.perMonth, largest))))))));
}

/**
 * A decorative bar, `value` as a share of `largest`. Its width is set through the CSSOM, which
 * the CSP's style-src allows.
 * @param {number} value
 * @param {number} largest
 * @param {string} [extra] another class, "month" for the compared month's bar
 * @returns {HTMLElement}
 */
function bar(value, largest, extra) {
  const el = h('span', { class: extra ? `bar ${extra}` : 'bar', 'aria-hidden': 'true' });
  el.style.width = `${largest > 0 ? Math.round((Math.max(0, value) * 100) / largest) : 0}%`;
  return el;
}

/**
 * Date, description, category and amount of each one-off, oldest first. Nothing when empty.
 * @param {State} state
 * @param {TypicalMonth} tm
 * @param {(minor: number) => string} money
 * @param {string[]} keepCapitals
 * @returns {HTMLElement|null}
 */
function oneOffList(state, tm, money, keepCapitals) {
  if (tm.oneOffs.length === 0) return null;
  const names = new Map(state.categories.map((c) => [c.id, c.name]));
  const buckets = new Map(state.buckets.map((b) => [b.id, b]));
  return h('section', { class: 'card', 'aria-labelledby': 'typical-oneoffs' },
    h('h3', { id: 'typical-oneoffs' }, 'One-offs'),
    help('Not included in regular spending.'),
    h('ul', { class: 'plain-list', 'aria-labelledby': 'typical-oneoffs' }, ...tm.oneOffs.map((o) => h('li', null,
      `${formatDate(o.txn.date)} · `,
      h('span', { class: 'raw' }, shownText(o.txn.rawText, buckets.get(o.txn.bucketId), keepCapitals)),
      ` · ${names.get(o.categoryId) ?? ''} · ${money(o.amountMinor)}`))));
}
