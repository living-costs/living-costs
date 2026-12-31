// Buckets screen: every bucket with its total and count over the analysis window, its category or
// a suggested one, search, a Show filter (All, Uncategorised, or Suggested: only buckets with a
// suggested category), sorting, merging and drill-in to the bucket's transactions.
//
// Totals cover every counted transaction, transfers included, since this is the raw list. A
// bucket whose counted rows use more than one currency shows "Several currencies" instead of a
// total. It is never added across currencies, even to sort: by Total it comes after every
// single-currency bucket, by name, and it is never the default name to keep when merging
// alongside a single-currency bucket.

/** @import {App} from '../main.js' */
/** @import {Bucket, Category, Transaction} from '../types.js' */
/** @import {MergeDraft} from './merge-dialog.js' */
/** @import {SplitDraft} from './split-bucket-dialog.js' */
import { h } from '../dom.js';
import { shownName } from '../bucket-name.js';
import { countedTransactions } from '../progress.js';
import { bucketDescriptions, renameBucket, setBucketCategory } from '../buckets.js';
import { sortedCategories } from '../categories.js';
import { formatMoney, currenciesOf, soleCurrency } from '../money.js';
import { cmp, compareNames } from '../order.js';
import { analysisWindow } from '../coverage.js';
import { formatMonth } from '../dates.js';
import { whileSaving, queueSave } from './saving.js';
import { field, focusKey, keyed, plural, selectBox, valueOf } from './form.js';
import { bucketSuggestions } from '../suggest.js';
import { appendMergeDialog } from './merge-dialog.js';
import { appendSplitBucketDialog } from './split-bucket-dialog.js';
import { renderTransactionList } from './transactions.js';
import { showing, back } from './subview.js';
import { categoryMatcher, isValidFilter } from '../category-filter.js';
import { categoryFilterField } from './category-filter.js';

/** @typedef {'total'|'name'|'count'} SortKey */
/** @typedef {'ascending'|'descending'} SortDir */
/** @typedef {'all'|'uncategorised'|'suggested'} Show */
/**
 * One row: the bucket, how many counted transactions it has, and the one currency they use
 * (null when there are none or several). `sum` is their signed minor sum, and is 0 when they
 * span several currencies (`mixed`), since those are never added together. `zero` is the
 * total shown when nothing is counted.
 * @typedef {{bucket: Bucket, sum: number, count: number, currency: string|null, mixed: boolean, zero: string}} Row
 */

/** The direction a column sorts in when first chosen: names A to Z, numbers largest first. */
/** @type {Record<SortKey, SortDir>} */
const FIRST_DIR = { total: 'descending', name: 'ascending', count: 'descending' };
/** @type {Record<SortKey, string>} */
const SORT_LABELS = { name: 'Name', total: 'Total', count: 'Transactions' };
/** @type {[Show, string][]} */
const SHOW_LABELS = [['all', 'All'], ['uncategorised', 'Uncategorised'], ['suggested', 'Suggested']];

/**
 * Screen state that is not saved. It survives redraws and leaving the screen, except the open
 * bucket, which reset() clears.
 */
const ui = {
  query: '',
  /** @type {Show} A suggestion exists only while a bucket is uncategorised, so each narrows the last. */
  show: 'all',
  /** The Category filter's value, as in category-filter.js. It matches the bucket's own category. */
  category: '',
  /** @type {SortKey} */
  sortKey: 'total',
  /** @type {SortDir} */
  sortDir: 'descending',
  /** @type {Set<string>} bucket ids */
  selected: new Set(),
  /** @type {MergeDraft|null} the merge dialog, when it is showing */
  merge: null,
  /** @type {string|null} the bucket opened for drill-in */
  drillId: null,
  /** @type {{value: string, error: string}|null} the open bucket's Rename form, when it is showing */
  rename: null,
  /** @type {SplitDraft|null} the open bucket's Split bucket dialog, when it is showing */
  split: null,
  /** @type {string|null} the bucket whose dropdown shows in place of its suggestion */
  choosing: null,
};

/**
 * Entering the screen from the nav shows the list, not a bucket opened earlier. Redraws after a
 * store change do not call this, so they stay in the bucket.
 */
export function reset() {
  closeBucket();
  ui.choosing = null;
}

/** Forget the open bucket and anything half done in it. */
function closeBucket() {
  ui.drillId = null;
  ui.rename = null;
  ui.split = null;
}

/** @param {string} id */
const nameKey = (id) => `bucket-name-${id}`;
/** @param {string} id */
const categoryKey = (id) => `bucket-category-${id}`;
/** @param {string} id */
const acceptKey = (id) => `bucket-accept-${id}`;

/**
 * Focus a row's dropdown, or its Accept when it shows a suggestion instead.
 * @param {string} id
 */
const focusRow = (id) => focusKey(keyed(categoryKey(id)) ? categoryKey(id) : acceptKey(id));

/**
 * @param {HTMLElement} root
 * @param {App} app
 * @returns {void}
 */
export function render(root, app) {
  const state = app.store.state;
  const ids = new Set(state.buckets.map((b) => b.id));
  for (const id of ui.selected) if (!ids.has(id)) ui.selected.delete(id);
  if (ui.drillId && !ids.has(ui.drillId)) closeBucket();
  if (ui.merge && (ui.selected.size < 2 || !ui.selected.has(ui.merge.nameFrom))) ui.merge = null;

  const titlebar = h('div', { class: 'titlebar' }, h('h2', { tabindex: '-1' }, 'Buckets'));
  root.append(titlebar);
  if (state.buckets.length === 0) {
    root.append(
      h('p', null, 'No buckets yet. Add your statements on the Accounts screen first.'),
      h('div', { class: 'actions' }, h('button', { type: 'button', onClick: () => app.navigate('accounts') }, 'Go to Accounts')));
    return;
  }
  const drilled = ui.drillId ? state.buckets.find((b) => b.id === ui.drillId) : undefined;
  if (drilled) {
    drillIn(root, app, drilled);
    return;
  }

  if (!isValidFilter(state, ui.category)) ui.category = '';
  const rows = bucketRows(app);
  const cats = sortedCategories(state);
  const { months } = analysisWindow(state, app.tuning);
  if (months.length > 0) {
    const first = formatMonth(months[0]);
    const last = formatMonth(months[months.length - 1]);
    titlebar.append(h('p', { id: 'buckets-window', class: 'muted' }, `Totals for ${first === last ? first : `${first} to ${last}`}`));
  }
  const results = h('div');
  const suggestions = bucketSuggestions(state);
  if (ui.choosing && !suggestions.has(ui.choosing)) ui.choosing = null;
  const bar = mergeBar(app);
  const update = () => drawList(app, results, rows, cats, suggestions, bar.update);
  root.append(h('section', { class: 'card', 'aria-label': 'All buckets' },
    h('div', { role: 'search', class: 'toolbar' },
      field('Search buckets', h('input', {
        type: 'search', class: 'search', value: ui.query, autocomplete: 'off', 'data-focus-key': 'buckets-search',
        placeholder: 'Search names and statement text',
        onInput: (/** @type {Event} */ e) => { ui.query = valueOf(e); update(); },
      }), { quiet: true }),
      showFilter(app, suggestions.size),
      categoryFilterField(state, {
        value: ui.category, uncategorised: false, quiet: true, focusKey: 'buckets-category',
        onChange: (value) => { ui.category = value; app.rerender(); },
      })),
    results,
    bar.el));
  update();
  if (ui.merge) showMergeDialog(root, app, ui.merge, rows);
}

/**
 * Show: All, Uncategorised or Suggested, as pressed buttons. Suggested carries the number of
 * suggestions, as the nav's Buckets button does.
 * @param {App} app
 * @param {number} n buckets with a suggestion
 * @returns {HTMLElement}
 */
function showFilter(app, n) {
  return h('div', { class: 'field show-filter', role: 'group', 'aria-labelledby': 'buckets-show' },
    h('span', { id: 'buckets-show', class: 'visually-hidden' }, 'Show'),
    h('div', { class: 'nav-row' }, ...SHOW_LABELS.map(([value, label]) => {
      const count = value === 'suggested' && n > 0;
      return h('button', {
        type: 'button', 'aria-pressed': ui.show === value ? 'true' : 'false', 'data-focus-key': `buckets-show-${value}`,
        // An explicit name, since hidden text in the button would add stray spaces to it.
        'aria-label': count ? `${label}, ${plural(n, 'suggestion', 'suggestions')}` : null,
        onClick: () => { ui.show = value; app.rerender(); },
      }, label, ...(count ? [' ', h('span', { class: 'count' }, String(n))] : []));
    })));
}

/**
 * Every bucket with its counted sum, count and currency.
 * @param {App} app
 * @returns {Row[]}
 */
function bucketRows(app) {
  const state = app.store.state;
  /** @type {Map<string, Transaction[]>} */
  const byBucket = new Map();
  /** @type {Map<string, Transaction[]>} every transaction each bucket has, counted or not */
  const own = new Map();
  for (const t of state.transactions) {
    const list = own.get(t.bucketId) ?? [];
    list.push(t);
    own.set(t.bucketId, list);
  }
  for (const t of countedTransactions(state, app.tuning)) {
    const list = byBucket.get(t.bucketId) ?? [];
    list.push(t);
    byBucket.set(t.bucketId, list);
  }
  return state.buckets.map((bucket) => {
    const txns = byBucket.get(bucket.id) ?? [];
    const mixed = currenciesOf(txns).length > 1;
    const ownCurrency = soleCurrency(own.get(bucket.id) ?? []);
    return {
      bucket,
      sum: mixed ? 0 : txns.reduce((s, t) => s + t.amountMinor, 0),
      count: txns.length,
      currency: soleCurrency(txns),
      mixed,
      zero: ownCurrency ? formatMoney(0, ownCurrency) : '0',
    };
  });
}

/**
 * The total as text: signed money, "Several currencies", or a zero total for a bucket with
 * nothing counted (in its own currency when it has just one).
 * @param {Row} r
 * @returns {string}
 */
function totalText(r) {
  if (r.currency) return formatMoney(r.sum, r.currency);
  return r.mixed ? 'Several currencies' : r.zero;
}

/**
 * @param {App} app
 * @param {Bucket} b
 * @returns {boolean}
 */
const isCategorised = (app, b) => b.categoryId !== undefined && app.store.state.categories.some((c) => c.id === b.categoryId);

/**
 * The rows that match the search and filter, in the chosen order. Ties fall back to name, then id.
 * By Total, buckets with several currencies come last in either direction, by name.
 * @param {App} app
 * @param {Row[]} rows
 * @param {Map<string, Category>} suggestions
 * @returns {Row[]}
 */
function shownRows(app, rows, suggestions) {
  const q = ui.query.trim().toLowerCase();
  const matches = (/** @type {Bucket} */ b) => q === ''
    || b.displayName.toLowerCase().includes(q) || b.keys.some((k) => k.toLowerCase().includes(q));
  const byName = (/** @type {Row} */ a, /** @type {Row} */ b) => compareNames(a.bucket.displayName, b.bucket.displayName)
    || cmp(a.bucket.id, b.bucket.id);
  /** @type {Record<SortKey, (a: Row, b: Row) => number>} ascending */
  const compare = {
    name: byName,
    total: (a, b) => Math.abs(a.sum) - Math.abs(b.sum),
    count: (a, b) => a.count - b.count,
  };
  const inCategory = categoryMatcher(app.store.state, ui.category);
  const sign = ui.sortDir === 'ascending' ? 1 : -1;
  /** @type {(a: Row, b: Row) => number} */
  const order = (a, b) => (ui.sortKey === 'total' && (a.mixed || b.mixed)
    ? Number(a.mixed) - Number(b.mixed)
    : sign * compare[ui.sortKey](a, b));
  return rows
    .filter((r) => matches(r.bucket) && inCategory(r.bucket.categoryId)
      && !(ui.show === 'uncategorised' && isCategorised(app, r.bucket))
      && !(ui.show === 'suggested' && !suggestions.has(r.bucket.id)))
    .sort((a, b) => order(a, b) || byName(a, b));
}

/**
 * How many buckets are ticked, Merge… and Clear. The count is always in the page, empty when none
 * are ticked, and changes in place, so it is announced. The buttons show once one is ticked. The bar
 * comes after the table and sticks to the bottom of the window, so it moves no row and stays in view.
 * @param {App} app
 * @returns {{el: HTMLElement, update: () => void}}
 */
function mergeBar(app) {
  const count = h('p', { id: 'buckets-selected', 'aria-live': 'polite' });
  const merge = /** @type {HTMLButtonElement} */ (h('button', {
    type: 'button', 'aria-describedby': 'buckets-selected', 'data-focus-key': 'buckets-merge',
    onClick: () => startMerge(app),
  }, 'Merge…'));
  const clear = h('button', {
    type: 'button', class: 'link',
    onClick: () => {
      ui.selected.clear();
      app.rerender();
      focusKey('buckets-search');
    },
  }, 'Clear');
  const el = h('div', { class: 'merge-bar' }, count, merge, clear);
  const update = () => {
    const n = ui.selected.size;
    count.textContent = n === 0 ? '' : `${plural(n, 'bucket', 'buckets')} selected`;
    merge.disabled = n < 2;
    merge.hidden = clear.hidden = n === 0;
    el.classList.toggle('showing', n > 0);
  };
  update();
  return { el, update };
}

/**
 * Redraw the table, or a message when nothing matches.
 * @param {App} app
 * @param {HTMLElement} results
 * @param {Row[]} rows
 * @param {Category[]} cats
 * @param {Map<string, Category>} suggestions
 * @param {() => void} onSelect called when a row is ticked or unticked
 */
function drawList(app, results, rows, cats, suggestions, onSelect) {
  const shown = shownRows(app, rows, suggestions);
  if (shown.length === 0) {
    results.replaceChildren(h('p', null, 'No buckets match.'));
    return;
  }
  /** @param {SortKey} key */
  const header = (key) => h('th', {
    scope: 'col', class: key === 'name' ? null : 'num', 'aria-sort': ui.sortKey === key ? ui.sortDir : null,
  }, h('button', {
    type: 'button', class: 'link sort', 'data-focus-key': `buckets-sort-${key}`,
    onClick: () => {
      ui.sortDir = ui.sortKey === key ? (ui.sortDir === 'ascending' ? 'descending' : 'ascending') : FIRST_DIR[key];
      ui.sortKey = key;
      app.rerender();
    },
  }, SORT_LABELS[key], ui.sortKey === key ? h('span', { 'aria-hidden': 'true' }, ui.sortDir === 'ascending' ? ' ↑' : ' ↓') : null));
  results.replaceChildren(h('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': 'Buckets' },
    h('table', { class: 'buckets' },
      h('thead', null, h('tr', null,
        h('th', { scope: 'col' }, 'Select'), header('name'),
        header('total'), header('count'), h('th', { scope: 'col' }, 'Category'))),
      h('tbody', null, ...shown.map((r, i) => bucketRow(app, r, cats, shown, i, suggestions, onSelect))))));
}

/**
 * Whether giving a bucket this category hides its row. Under Uncategorised or Suggested, any
 * category hides it, since only uncategorised buckets have a suggestion. The Category filter
 * hides it when the category does not match.
 * @param {App} app
 * @param {string} value a category id, or '' for none
 * @returns {boolean}
 */
function hides(app, value) {
  return (ui.show !== 'all' && value !== '')
    || !categoryMatcher(app.store.state, ui.category)(value || undefined);
}

/**
 * @param {App} app
 * @param {Row} r
 * @param {Category[]} cats
 * @param {Row[]} shown the rows on screen, in order
 * @param {number} i this row's place in `shown`
 * @param {Map<string, Category>} suggestions the suggested category for each bucket that has one
 * @param {() => void} onSelect
 * @returns {HTMLElement}
 */
function bucketRow(app, r, cats, shown, i, suggestions, onSelect) {
  const b = r.bucket;
  const name = shownName(b, app.tuning);
  const current = cats.some((c) => c.id === b.categoryId) ? b.categoryId : '';
  /** @param {string} value a category id, or '' for none */
  const choose = (value) => {
    // A row that the filter will hide hands focus to its neighbour before the redraw.
    if (hides(app, value)) {
      const next = shown[i + 1] ?? shown[i - 1];
      if (next) focusRow(next.bucket.id);
    }
    // Queued, not dropped, so a second quick change is saved too.
    queueSave(async () => {
      const held = keyed(categoryKey(b.id))?.matches(':focus');
      try {
        await app.store.apply(setBucketCategory(app.store.state, b.id, value === '' ? undefined : value));
      } catch (err) {
        // Nothing was saved: redraw so the select shows what the bucket still has.
        app.rerender();
        throw err;
      }
      // Taking the category away can bring a suggestion back in the dropdown's place.
      if (held && !keyed(categoryKey(b.id))) focusRow(b.id);
    });
  };
  const select = h('select', {
    'aria-label': `Category for ${name}`, 'data-focus-key': categoryKey(b.id),
    onChange: (/** @type {Event} */ e) => choose(valueOf(e)),
  },
  ...cats.map((c) => h('option', { value: c.id, selected: c.id === current }, c.name)),
  h('option', { value: '', selected: current === '' }, current === '' ? 'Choose a category' : '(none)'));
  const suggestion = ui.choosing === b.id ? undefined : suggestions.get(b.id);
  /** Show the dropdown in place of the suggestion, with focus. */
  const showSelect = () => {
    ui.choosing = b.id;
    app.rerender();
    focusKey(categoryKey(b.id));
  };
  return h('tr', null,
    h('td', null, h('input', {
      type: 'checkbox', class: 'select', checked: ui.selected.has(b.id), 'aria-label': `Select ${name}`,
      'data-focus-key': `bucket-select-${b.id}`,
      onChange: (/** @type {Event} */ e) => {
        if (/** @type {HTMLInputElement} */ (e.target).checked) ui.selected.add(b.id);
        else ui.selected.delete(b.id);
        onSelect();
      },
    })),
    h('th', { scope: 'row' }, h('button', {
      type: 'button', class: 'link name', 'data-focus-key': nameKey(b.id),
      onClick: () => {
        ui.drillId = b.id;
        app.rerender();
        focusKey('bucket-heading');
      },
    }, name)),
    h('td', { class: 'num total' }, totalText(r)),
    h('td', { class: 'num count' }, String(r.count)),
    h('td', null, suggestion ? h('div', { class: 'suggestion' },
      h('span', { class: 'suggested-chip' }, suggestion.name),
      h('span', { class: 'row-actions' },
        h('button', {
          type: 'button', class: 'link', 'aria-label': `Accept ${suggestion.name} for ${name}`,
          'data-focus-key': acceptKey(b.id), 'data-saves': true,
          // Focus moves to the next Accept, so holding Enter would accept them all, unseen.
          onKeydown: (/** @type {KeyboardEvent} */ e) => { if (e.key === 'Enter' && e.repeat) e.preventDefault(); },
          onClick: () => {
            // A row that stays keeps focus, on its dropdown; choose() hands it on from one that goes.
            if (!hides(app, suggestion.id)) showSelect();
            choose(suggestion.id);
          },
        }, 'Accept'),
        h('button', {
          type: 'button', class: 'link quiet', 'aria-label': `Choose another category for ${name}`,
          'data-focus-key': `bucket-other-${b.id}`, onClick: showSelect,
        }, 'Choose another'))) : selectBox(select)));
}

/**
 * Show the merge dialog with its defaults: the name of the selected bucket with the largest
 * absolute total, and that bucket's category, else the first selected one that has one.
 * Buckets with several currencies have no total, so one is the default only when every selected
 * bucket has several (then the first).
 * @param {App} app
 */
function startMerge(app) {
  const rows = bucketRows(app).filter((r) => ui.selected.has(r.bucket.id));
  if (rows.length < 2) return;
  const single = rows.filter((r) => !r.mixed);
  const largest = single.length === 0 ? rows[0]
    : single.reduce((best, r) => (Math.abs(r.sum) > Math.abs(best.sum) ? r : best));
  const withCategory = [largest, ...rows].find((r) => isCategorised(app, r.bucket));
  ui.merge = { nameFrom: largest.bucket.id, categoryId: withCategory?.bucket.categoryId ?? '' };
  app.rerender();
}

/**
 * The merge dialog for the ticked buckets, in the order of `rows`.
 * @param {HTMLElement} root
 * @param {App} app
 * @param {MergeDraft} d
 * @param {Row[]} rows
 */
function showMergeDialog(root, app, d, rows) {
  const selected = new Set(ui.selected);
  appendMergeDialog(root, app, {
    draft: d,
    buckets: rows.map((r) => r.bucket).filter((b) => selected.has(b.id)),
    onCancel: () => {
      ui.merge = null;
      app.rerender();
      focusKey('buckets-merge');
    },
    onSaving: (survivorId) => {
      ui.merge = null;
      ui.selected.clear();
      focusKey(nameKey(survivorId));
    },
    onFailed: () => {
      for (const id of selected) ui.selected.add(id);
      ui.merge = d;
      app.rerender();
    },
  });
}

/**
 * One bucket's transactions, with search, and beside its name Rename, Split bucket… (when it holds
 * more than one description) and Back to buckets. Browser back does the same as Back to buckets.
 * @param {HTMLElement} root
 * @param {App} app
 * @param {Bucket} b
 */
function drillIn(root, app, b) {
  const name = shownName(b, app.tuning);
  root.append(h('div', { class: 'view-heading' },
    h('h3', { tabindex: '-1', 'data-focus-key': 'bucket-heading' }, name),
    ui.rename ? null : h('button', {
      type: 'button', class: 'link', 'data-focus-key': 'bucket-rename',
      onClick: () => {
        ui.rename = { value: name, error: '' };
        app.rerender();
        focusKey('bucket-rename-input');
      },
    }, 'Rename'),
    // Not while renaming: a split leaves the bucket, which would lose the typed name.
    !ui.rename && bucketDescriptions(app.store.state, b.id).length > 1 ? h('button', {
      type: 'button', class: 'link', 'data-focus-key': 'bucket-split',
      onClick: () => {
        ui.split = { keys: new Set(), error: '' };
        app.rerender();
      },
    }, 'Split bucket…') : null,
    h('button', { type: 'button', class: 'secondary', 'data-focus-key': 'bucket-back', onClick: back }, 'Back to buckets')));
  if (ui.rename) root.append(renameForm(app, b, ui.rename));
  renderTransactionList(root, app, { bucketId: b.id });
  if (ui.split) showSplitDialog(root, app, b, ui.split);
  showing(() => {
    closeBucket();
    app.rerender();
    focusKey(nameKey(b.id));
  });
}

/**
 * The Split bucket dialog. After a split, the list shows with focus on the new bucket, ready to
 * recategorise. A search or filter that would hide it is cleared.
 * @param {HTMLElement} root
 * @param {App} app
 * @param {Bucket} b
 * @param {SplitDraft} d
 */
function showSplitDialog(root, app, b, d) {
  appendSplitBucketDialog(root, app, {
    draft: d, bucket: b,
    onCancel: () => {
      ui.split = null;
      app.rerender();
      focusKey('bucket-split');
    },
    onSaving: closeBucket,
    onSaved: (id) => {
      if (!keyed(nameKey(id))) {
        Object.assign(ui, { query: '', show: 'all', category: '' });
        app.rerender();
      }
      focusKey(nameKey(id));
    },
    onFailed: () => {
      Object.assign(ui, { drillId: b.id, split: d });
      app.rerender();
    },
  });
}

/**
 * The bucket's new name, with Save and Cancel.
 * @param {App} app
 * @param {Bucket} b
 * @param {{value: string, error: string}} d
 * @returns {HTMLElement}
 */
function renameForm(app, b, d) {
  const close = () => {
    ui.rename = null;
    app.rerender();
    focusKey('bucket-rename');
  };
  const errorId = 'bucket-rename-error';
  const input = h('input', {
    type: 'text', class: 'name-input', value: d.value, autocomplete: 'off',
    'aria-label': `New name for ${shownName(b, app.tuning)}`, 'data-focus-key': 'bucket-rename-input',
    'aria-invalid': d.error ? 'true' : null, 'aria-describedby': d.error ? errorId : null,
    onInput: (/** @type {Event} */ e) => { d.value = valueOf(e); },
    onKeydown: (/** @type {KeyboardEvent} */ e) => { if (e.key === 'Escape') close(); },
  });
  const form = h('form', {
    class: 'inline-form', novalidate: true,
    onSubmit: (/** @type {Event} */ e) => {
      e.preventDefault();
      whileSaving(form, async () => {
        const result = renameBucket(app.store.state, b.id, d.value, app.tuning);
        if (result && 'error' in result) {
          d.error = result.error;
          app.rerender();
          focusKey('bucket-rename-input');
          return;
        }
        // Close the form only once the save is accepted, so a failed save keeps the typed name.
        if (result) await app.store.apply(result);
        close();
      }, input);
    },
  },
  input,
  d.error ? h('p', { class: 'error', id: errorId }, d.error) : null,
  h('div', { class: 'row-actions' },
    h('button', { type: 'submit', 'data-saves': true }, 'Save'),
    h('button', { type: 'button', class: 'secondary', onClick: close }, 'Cancel')));
  return form;
}
