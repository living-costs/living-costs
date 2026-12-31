// Accounts screen, one section at a time: the import flow, with the accounts that have a statement
// ready to import; the months covered by each account; and each account with its imported files and
// Undo. An import in progress is kept while another section shows. If something there changes the
// data under it, the flow plans again before it saves.

/** @import {App} from '../main.js' */
/** @import {Account, Batch} from '../types.js' */
import { h } from '../dom.js';
import { undoBatches } from '../import.js';
import { accountsByMonth, monthsByYear } from '../coverage.js';
import { formatDate, formatMonth, localDay, monthOf, monthRange } from '../dates.js';
import { statementsReady, latestCheck } from '../statements.js';
import { renderImport, importActive } from './import.js';
import { whileSaving, isSaving, queueSave } from './saving.js';
import { cmp } from '../order.js';
import { help, plural, field, valueOf } from './form.js';
import { sectionTabs } from './section-tabs.js';
import { setAccountKind, skipCheck, setReminders } from '../accounts.js';

export const ACCOUNT_KIND_LABELS = { bank: 'Bank', card: 'Card', savings: 'Savings', placeholder: 'Card (not imported)' };

/** The kinds an account with a mapping can have, in menu order. */
export const MAPPED_KINDS = /** @type {const} */ (['bank', 'card', 'savings']);

/** @typedef {'import'|'months'|'accounts'} SectionId */

/** The section on show. @type {SectionId} */
let section = 'import';

/** Entering the screen from the nav goes back to Import. An import in progress is kept. */
export function reset() {
  section = 'import';
}

/** @type {Record<SectionId, (app: App) => HTMLElement>} */
const SECTIONS = { import: importSection, months: byMonth, accounts: accountList };

/**
 * @param {HTMLElement} root
 * @param {App} app
 * @returns {void}
 */
export function render(root, app) {
  root.append(
    h('h2', { tabindex: '-1' }, 'Accounts'),
    sectionTabs({
      label: 'Accounts sections', prefix: 'accounts', current: section,
      sections: [
        { id: 'import', label: 'Import' },
        { id: 'months', label: 'Months covered' },
        { id: 'accounts', label: 'Your accounts' },
      ],
      onPick: (id) => {
        section = /** @type {SectionId} */ (id);
        app.rerender();
      },
    }),
    SECTIONS[section](app));
}

/**
 * The import flow, with Ready to import beside it until files are chosen.
 * @param {App} app
 * @returns {HTMLElement}
 */
function importSection(app) {
  const card = h('section', { class: 'card', 'aria-labelledby': 'import-heading' },
    h('h3', { id: 'import-heading' }, 'Import statements'));
  renderImport(card, app);
  // After renderImport, which can end an import that is out of date.
  const ready = importActive() ? null : readyList(app);
  return h('div', { class: ready ? 'beside' : importActive() ? null : 'narrow' }, card, ready);
}

/**
 * The accounts whose next statement should be out by now, each with Skip this month and Stop
 * reminding, or null when there are none.
 * @param {App} app
 * @returns {HTMLElement|null}
 */
function readyList(app) {
  const today = localDay(new Date());
  const ready = statementsReady(app.store.state, app.tuning, today);
  if (ready.length === 0) return null;
  const check = monthOf(latestCheck(today, app.tuning.statementCheckDay));
  const card = h('section', { class: 'card', 'aria-labelledby': 'ready-heading' },
    h('h3', { id: 'ready-heading' }, 'Ready to import'),
    help('A new statement should be out for these.'));
  card.append(h('ul', { class: 'ready' }, ...ready.map(({ account, coveredTo }) => h('li', null,
    h('div', null, h('strong', null, account.name), h('span', { class: 'detail' }, `Imported to ${formatDate(coveredTo)}`)),
    h('div', { class: 'actions' },
      h('button', {
        type: 'button', class: 'link', 'aria-label': `Skip this month, ${account.name}`, 'data-saves': true,
        onClick: () => whileSaving(card, () => app.store.apply(skipCheck(app.store.state, account.id, check))),
      }, 'Skip this month'),
      h('button', {
        type: 'button', class: 'link', 'aria-label': `Stop reminding, ${account.name}`, 'data-saves': true,
        onClick: () => whileSaving(card, () => app.store.apply(setReminders(app.store.state, account.id, false))),
      }, 'Stop reminding'))))));
  return card;
}

/**
 * Ask, then remove these batches and their transactions. Declined, nothing changes. It asks
 * before the save starts, so a declined Undo leaves focus on its button; while another save is
 * in flight it does nothing, as whileSaving would.
 * @param {App} app
 * @param {Batch[]} list
 * @param {HTMLElement} scope its Undo buttons are disabled while the save is in flight
 * @returns {Promise<void>}
 */
async function undo(app, list, scope) {
  if (isSaving()) return;
  const ids = new Set(list.map((b) => b.id));
  const n = app.store.state.transactions.filter((t) => ids.has(t.batchId)).length;
  const files = list.map((b) => b.fileName).join(', ');
  const again = list.length === 1 ? 'the file' : 'the files';
  if (!confirm(`Remove the ${plural(n, 'transaction', 'transactions')} from ${files}? You can import ${again} again later.`)) return;
  await whileSaving(scope, () => app.store.apply(undoBatches(app.store.state, [...ids])));
}

/**
 * @param {App} app
 * @returns {HTMLElement}
 */
function accountList(app) {
  const { accounts, batches } = app.store.state;
  const list = h('section', { 'aria-labelledby': 'accounts-heading' },
    h('h3', { id: 'accounts-heading', class: 'visually-hidden' }, 'Your accounts'));
  if (accounts.length === 0) {
    list.append(h('p', null, 'No accounts yet.'));
    return list;
  }
  for (const account of accounts) {
    const own = batches.filter((b) => b.accountId === account.id)
      .sort((a, b) => cmp(a.coversFrom, b.coversFrom));
    list.append(accountCard(app, account, own));
  }
  return list;
}

/**
 * @param {App} app
 * @param {Account} account
 * @param {Batch[]} own sorted by coversFrom
 * @returns {HTMLElement}
 */
function accountCard(app, account, own) {
  const about = h('div', { class: 'account-about' });
  const card = h('div', { class: 'card' }, h('div', { class: 'titlebar' }, h('h4', null, account.name), about));
  if (account.kind === 'placeholder') {
    about.append(h('span', null, ACCOUNT_KIND_LABELS.placeholder));
  } else {
    about.append(field(h('span', null, 'Kind', h('span', { class: 'visually-hidden' }, ` for ${account.name}`)), h('select', {
      'data-focus-key': `kind-${account.id}`,
      onChange: (/** @type {Event} */ e) => {
        const kind = MAPPED_KINDS.find((k) => k === valueOf(e));
        if (!kind) return;
        // Queued, not dropped, so a change made during another save is saved too.
        queueSave(async () => {
          try {
            await app.store.apply(setAccountKind(app.store.state, account.id, kind));
          } catch (err) {
            // Nothing was saved: redraw so the select shows the kind the account still has.
            app.rerender();
            throw err;
          }
        });
      },
    }, ...MAPPED_KINDS.map((k) => h('option', { value: k, selected: account.kind === k }, ACCOUNT_KIND_LABELS[k])))));
  }
  about.append(h('span', { class: 'muted' }, account.currency));
  if (account.remindersOff) {
    about.append(h('span', null, 'Reminders are off'), h('button', {
      type: 'button', class: 'secondary', 'aria-label': `Turn reminders on, ${account.name}`, 'data-saves': true,
      onClick: () => whileSaving(card, () => app.store.apply(setReminders(app.store.state, account.id, true))),
    }, 'Turn reminders on'));
  }
  if (own.length === 0) {
    card.append(h('p', null, 'No statements imported.'));
    return card;
  }
  card.append(h('table', { class: 'statements' },
    h('caption', { class: 'visually-hidden' }, `Statements for ${account.name}`),
    h('thead', null, h('tr', null,
      h('th', { scope: 'col' }, 'File'), h('th', { scope: 'col' }, 'Covers'),
      h('th', { scope: 'col', class: 'num' }, 'Rows'), h('th', { scope: 'col' }, h('span', { class: 'visually-hidden' }, 'Undo')))),
    h('tbody', null, ...own.map((b) => h('tr', null,
      h('td', null, b.fileName),
      h('td', null, `${formatDate(b.coversFrom)} to ${formatDate(b.coversTo)}`),
      h('td', { class: 'num' }, String(b.rowCount)),
      h('td', null, h('button', {
        type: 'button', class: 'link', 'aria-label': `Undo ${b.fileName}`, 'data-focus-key': `undo-${b.id}`, 'data-saves': true,
        onClick: () => undo(app, [b], card),
      }, 'Undo')))))));

  /** @type {Map<string, Batch[]>} */
  const byImport = new Map();
  for (const b of own) byImport.set(b.importId, [...(byImport.get(b.importId) ?? []), b]);
  const multi = [...byImport.values()].filter((list) => list.length > 1);
  multi.forEach((list, i) => {
    const id = `together-${account.id}-${i}`;
    card.append(h('div', { class: 'actions' },
      h('p', { id }, `Imported together: ${list.map((b) => b.fileName).join(', ')}.`),
      h('button', {
        type: 'button', class: 'secondary', 'aria-describedby': id, 'data-focus-key': `undo-import-${list[0].importId}`, 'data-saves': true,
        onClick: () => undo(app, list, card),
      }, 'Undo this import')));
  });
  return card;
}

/** The rows of accountsByMonth. @typedef {ReturnType<typeof accountsByMonth>['rows']} CoverageRows */

/** What each look means. Screen readers hear it in the cells. @type {[status: string, text: string][]} */
const COVERAGE_KEY = [['covered', 'Whole month'], ['partial', 'Part of the month'], ['missing', 'No statement']];

/**
 * A table for each calendar year, newest first, so more months add tables and not columns.
 * @param {App} app
 * @returns {HTMLElement}
 */
function byMonth(app) {
  const { months, rows } = accountsByMonth(app.store.state, app.tuning);
  const card = h('section', { class: 'card', 'aria-labelledby': 'by-month-heading' },
    h('h3', { id: 'by-month-heading', class: 'visually-hidden' }, 'Months covered'));
  if (months.length === 0) {
    card.append(h('p', null, 'Nothing imported yet.'));
    return card;
  }
  const first = formatMonth(months[0]);
  const last = formatMonth(months[months.length - 1]);
  card.append(
    help(`Transactions in each month your statements cover, ${first === last ? first : `${first} to ${last}`}.`),
    h('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': 'Months covered by year' },
      ...monthsByYear(months).map(({ year, months: shown }) => yearTable(year, shown, rows))),
    h('p', { class: 'by-month-key', 'aria-hidden': 'true' },
      ...COVERAGE_KEY.map(([status, text]) => h('span', { class: 'key' }, h('span', { class: `swatch cell-${status}` }), text))));
  return card;
}

/**
 * @param {string} year
 * @param {(string|null)[]} months January to December, null for one no account's statements reach
 * @param {CoverageRows} rows
 * @returns {HTMLElement}
 */
function yearTable(year, months, rows) {
  return h('table', { class: 'by-month', 'aria-label': `Months covered, ${year}` },
    h('thead', null, h('tr', null,
      h('th', { scope: 'col' }, year),
      ...monthRange(`${year}-01`, `${year}-12`).map((m) => h('th', { scope: 'col' },
        formatMonth(m).split(' ')[0], h('span', { class: 'visually-hidden' }, ` ${year}`))))),
    h('tbody', null, ...rows.map(({ account, cells }) => h('tr', null,
      h('th', { scope: 'row' }, account.name),
      ...(account.kind === 'placeholder'
        ? [h('td', { colspan: String(months.length), class: 'cell-not-itemised' }, 'Not itemised')]
        : months.map((m) => coverageCell(cells.find((c) => c.month === m))))))));
}

/**
 * The month's transaction count, or None. Its look says whether the statements cover the whole
 * month, and part of a month is also said in words for screen readers.
 * @param {CoverageRows[number]['cells'][number]|undefined} cell
 * @returns {HTMLElement}
 */
function coverageCell(cell) {
  if (!cell) return h('td');
  return h('td', { class: `cell-${cell.status}` }, h('span', null, cell.status === 'missing' ? 'None' : String(cell.count),
    cell.status === 'partial' ? h('span', { class: 'visually-hidden' }, ', part of the month') : null));
}
