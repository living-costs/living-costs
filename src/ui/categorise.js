// Categorise screen: progress by value, then one bucket at a time, largest first: what it is, every
// category in its group (number keys for the first ten), then related buckets, unusual amounts,
// repeating amounts and flagged rows for this bucket.

/** @import {App} from '../main.js' */
/** @import {Bucket, Category, Transaction, Changes} from '../types.js' */
/** @import {BucketCount} from '../progress.js' */
/** @import {PressedMonth} from './month-grid.js' */
/** @import {MergeDraft} from './merge-dialog.js' */
/** @typedef {ReturnType<typeof bucketMonths>} BucketMonths */
import { h } from '../dom.js';
import { isBucketName, shownName, shownText, withoutRepeat } from '../bucket-name.js';
import { bucketCounts, cardQueue, progress, percentDone, monthlyFigure, bucketMonths } from '../progress.js';
import { relatedBuckets, unusualTransactions, repeatingAmounts } from '../insights.js';
import { createAmountRule, resolveFlag } from '../rules.js';
import { setBucketCategory } from '../buckets.js';
import { categoryGroups, orderedCategories, sortedCategories } from '../categories.js';
import { setCategoryOverride, dismissUnusual } from '../overrides.js';
import { combine } from '../changes.js';
import { formatMoney, soleCurrency } from '../money.js';
import { cmp } from '../order.js';
import { formatDate, monthOf } from '../dates.js';
import { whileSaving } from './saving.js';
import { monthGrid } from './month-grid.js';
import { renderTransactionList } from './transactions.js';
import { suggestCategory } from '../suggest.js';
import { appendMergeDialog } from './merge-dialog.js';
import { focusKey, onePress, plural, valueOf, field, emptyDraft, categoryForm, categoryHint } from './form.js';

/**
 * Apply the Changes that `build` returns (built when the save starts), one save at a time. `after`
 * runs only once the save is accepted, so form input survives a failed or skipped save.
 * @typedef {(build: () => Changes, after?: () => void) => void} Save
 */

const PERIOD_ADVERB = { week: 'weekly', month: 'monthly', year: 'yearly' };

/**
 * Card state that is not saved: which inline form is showing, its values and any error.
 * It survives redraws, and resets when the card moves to another bucket.
 */
const ui = {
  /** @type {string|null} */
  bucketId: null,
  newOpen: false,
  draft: emptyDraft(),
  newError: '',
  /** @type {string|null} transaction id */
  moveId: null,
  moveTarget: '',
  moveError: '',
  /** @type {number|null} amountMinor */
  repeatAmount: null,
  repeatName: '',
  repeatCount: '1',
  /** @type {{field: 'name'|'count', message: string}|null} */
  repeatError: null,
  /** @type {PressedMonth|null} the Each month cell pressed, if any */
  month: null,
  /** @type {{otherId: string, draft: MergeDraft}|null} the merge dialog, when it is showing */
  merge: null,
};

/** @param {string} bucketId */
function resetUi(bucketId) {
  Object.assign(ui, {
    bucketId, month: null, newOpen: false, draft: emptyDraft(), newError: '',
    moveId: null, moveTarget: '', moveError: '', repeatAmount: null, repeatName: '', repeatCount: '1', repeatError: null,
    merge: null,
  });
}

/**
 * @param {Transaction} t
 * @returns {string}
 */
const absMoney = (t) => formatMoney(Math.abs(t.amountMinor), t.currency);

/**
 * @param {HTMLElement} root
 * @param {App} app
 * @returns {void}
 */
export function render(root, app) {
  const state = app.store.state;
  root.append(h('h2', { tabindex: '-1', class: 'visually-hidden' }, 'Categorise'));
  if (state.transactions.length === 0) {
    root.append(
      h('p', null, 'Nothing to categorise yet. Add your statements on the Accounts screen first.'),
      h('div', { class: 'actions' }, h('button', { type: 'button', onClick: () => app.navigate('accounts') }, 'Go to Accounts')));
    return;
  }
  const counts = bucketCounts(state, app.tuning);
  root.append(progressLine(app, counts));

  const queue = cardQueue(state, app.tuning, app.session.skipped);
  if (queue.length === 0) {
    root.append(finished(app));
    return;
  }
  // Stay on the current card while it is still in the queue, even if a change (such as making
  // an amount rule) moved it down; otherwise take the first.
  const bucket = queue.find((b) => b.id === ui.bucketId) ?? queue[0];
  if (ui.bucketId !== bucket.id) resetUi(bucket.id);
  root.append(card(app, bucket, counts));
  if (ui.merge) showMergeDialog(root, app, bucket, ui.merge);
}

/**
 * "Z% categorised", a bar, and "N buckets left". Only the buckets left are shown when the counted
 * transactions use more than one currency, since their amounts can't be added together.
 * @param {App} app
 * @param {Map<string, BucketCount>} counts
 * @returns {HTMLElement}
 */
function progressLine(app, counts) {
  const { categorisedAbs, totalAbs, bucketsLeft } = progress(app.store.state, app.tuning);
  const left = h('span', { class: 'muted' }, `${plural(bucketsLeft, 'bucket', 'buckets')} left`);
  const currency = soleCurrency([...counts.values()].flatMap((c) => c.txns));
  // The nav's Categorise tab shows the same percent, under the same conditions (categorisedPercent).
  if (!currency || totalAbs === 0) return h('p', { id: 'categorise-progress' }, left);
  const percent = `${percentDone(categorisedAbs, totalAbs)}%`;
  const bar = h('span', { class: 'bar' });
  bar.style.width = percent;
  return h('p', { id: 'categorise-progress' },
    h('span', null, h('strong', null, percent), ' categorised'), ' ',
    h('span', { class: 'rail', 'aria-hidden': 'true' }, bar), ' ', left);
}

/**
 * Shown when no card is left: either everything is done, or the rest was skipped.
 * @param {App} app
 * @returns {HTMLElement}
 */
function finished(app) {
  const skipped = cardQueue(app.store.state, app.tuning, new Set()).length > 0;
  if (skipped) {
    return h('div', null,
      h('p', null, 'You skipped the buckets that are left.'),
      h('div', { class: 'actions' },
        h('button', {
          type: 'button', 'data-focus-key': 'show-skipped',
          onClick: () => { app.session.skipped.clear(); app.rerender(); },
        }, 'Show skipped buckets'),
        h('button', { type: 'button', class: 'secondary', onClick: () => app.navigate('typical') }, 'Stop here')));
  }
  return h('div', null,
    h('p', null, 'Every bucket has a category.'),
    h('div', { class: 'actions' },
      h('button', { type: 'button', onClick: () => app.navigate('typical') }, 'See your typical month')));
}

/**
 * @param {App} app
 * @param {Bucket} bucket
 * @param {Map<string, BucketCount>} counts
 * @returns {HTMLElement}
 */
function card(app, bucket, counts) {
  const state = app.store.state;
  const cats = orderedCategories(state, app.defaults);
  const all = state.transactions.filter((t) => t.bucketId === bucket.id);

  /** @type {Save} */
  const save = (build, after) => whileSaving(el, async () => {
    await app.store.apply(build());
    if (after) {
      after();
      app.rerender();
    }
  }, el);
  /** @param {string} categoryId */
  const assign = (categoryId) => save(() => setBucketCategory(app.store.state, bucket.id, categoryId));

  const suggested = suggestCategory(state, bucket);

  const el = h('section', {
    id: 'card', tabindex: '0', 'aria-labelledby': 'card-heading', 'data-focus-key': 'card',
    onKeydown: (/** @type {KeyboardEvent} */ e) => {
      if (e.key === 'Enter' && e.target === el && suggested && !e.repeat && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        assign(suggested.id);
        return;
      }
      if (!app.tuning.firstTenKeys || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (!/^[0-9]$/.test(e.key)) return;
      const c = cats[e.key === '0' ? 9 : Number(e.key) - 1];
      if (!c) return;
      e.preventDefault();
      assign(c.id);
    },
  });

  const current = bucket.categoryId ? cats.find((c) => c.id === bucket.categoryId) : undefined;
  const count = counts.get(bucket.id);
  const months = count ? bucketMonths(state, app.tuning, count) : undefined;
  const each = count && months ? eachMonth(app, bucket, count, months) : null;
  /** @type {(HTMLElement|null)[]} */
  const children = [
    h('div', { class: 'card bucket-card' },
      h('div', null,
        h('h3', { id: 'card-heading' }, shownName(bucket, app.tuning)),
        h('p', { id: 'card-summary', class: 'muted' }, summaryText(count, months)),
        current ? h('p', null, `Category: ${current.name}`) : null,
        each && each.grid),
      h('div', null,
        h('div', { class: 'actions' },
          h('button', {
            type: 'button', class: 'secondary', 'data-focus-key': 'skip',
            onClick: () => { app.session.skipped.add(bucket.id); app.rerender(); },
          }, 'Skip for now'),
          h('button', { type: 'button', class: 'secondary', onClick: () => app.navigate('typical') }, 'Stop here')),
        examples(app, bucket, all)),
      each && each.list),
    question(app, bucket, cats, assign, suggested, el),
    related(app, bucket, counts),
    unusual(app, bucket, all, sortedCategories(state), save),
    repeating(app, bucket, all, save),
    flagged(app, bucket, all, save),
  ];
  for (const child of children) if (child) el.append(child);
  return el;
}

/**
 * "£X over N months · M transactions · about £Y a month", from the counted transactions not
 * moved to another category. Each account counts over its own months (D1), so "over N months" is
 * left out when the bucket's accounts count different numbers of months.
 * @param {BucketCount|undefined} count
 * @param {BucketMonths|undefined} months
 * @returns {string}
 */
function summaryText(count, months) {
  if (!count || !months) return 'None of its transactions fall in the months being counted.';
  const kept = months.kept;
  if (!kept) return 'Every one of its transactions in the months being counted is moved to another category.';
  const { perMonth, months: n } = monthlyFigure(kept, months.accountMonths);
  const over = n === null ? '' : ` over ${plural(n, 'month', 'months')}`;
  const txns = plural(kept.txns.length, 'transaction', 'transactions');
  const currency = soleCurrency(kept.txns);
  if (!currency) return `${txns}${over}`;
  const monthly = n !== 0 ? ` · about ${formatMoney(perMonth, currency)} a month` : '';
  return `${formatMoney(kept.absTotal, currency)}${over} · ${txns}${monthly}`;
}

/**
 * Each month: the bucket's monthly totals, without transactions moved to another category.
 * Pressing a month lists its transactions, moved ones included, each with Counts as. Amounts are
 * shown only when the bucket's counted transactions share one currency.
 * @param {App} app
 * @param {Bucket} bucket
 * @param {BucketCount} count
 * @param {BucketMonths} months
 * @returns {{grid: HTMLElement, list: HTMLElement|null}|null} the bars, and the pressed month's transactions
 */
function eachMonth(app, bucket, count, months) {
  const currency = soleCurrency(count.txns);
  if (!currency) return null;
  const pressed = ui.month;
  if (pressed && !months.accounts.some((a) => a.accountId === pressed.accountId
    && a.cells.some((c) => c.month === pressed.month && c.total !== null))) ui.month = null;
  const accountNames = new Map(app.store.state.accounts.map((a) => [a.id, a.name]));
  const grid = h('section', { 'aria-labelledby': 'card-each-month' },
    h('h4', { id: 'card-each-month', class: 'visually-hidden' }, 'Each month'),
    monthGrid({
      prefix: 'card', series: months.accounts, pressed: ui.month, currency,
      money: (minor) => formatMoney(minor, currency),
      label: (accountId) => accountNames.get(accountId) ?? '',
      onToggle: (next) => { ui.month = next; app.rerender(); },
    }));
  const month = ui.month;
  if (!month) return { grid, list: null };
  const ids = new Set(count.txns.filter((t) => t.accountId === month.accountId && monthOf(t.date) === month.month).map((t) => t.id));
  const list = h('div', { class: 'month-list' });
  renderTransactionList(list, app, {
    bucketId: bucket.id,
    only: { key: `card:${bucket.id}`, ids, bucketIds: [bucket.id], categoryName: '', partMinor: new Map() },
  });
  return { grid, list };
}

/**
 * Up to three of the bucket's rows, newest first, preferring different raw texts. Text that only
 * repeats the card's heading is left out.
 * @param {App} app
 * @param {Bucket} bucket
 * @param {Transaction[]} all
 * @returns {HTMLElement}
 */
function examples(app, bucket, all) {
  const newest = [...all].sort((a, b) => cmp(b.date, a.date));
  const seen = new Set();
  const distinct = newest.filter((t) => !seen.has(t.rawText) && seen.add(t.rawText));
  const picked = [...distinct, ...newest.filter((t) => !distinct.includes(t))].slice(0, 3);
  return h('ul', { class: 'plain-list examples', 'aria-label': 'Example transactions' },
    ...picked.map((t) => h('li', null,
      h('span', { class: 'muted' }, formatDate(t.date)), ' ',
      isBucketName(t.rawText, bucket, app.tuning) ? null
        : h('span', { class: 'raw', title: t.rawText }, withoutRepeat(t.rawText, app.tuning.repeatedNameColumn)), ' ',
      h('span', { class: 'num' }, absMoney(t)))));
}

/** The columns the groups sit in, by group id. */
const COLUMNS = [['variable'], ['annual'], ['fixed', 'oneoff', 'notitemised', 'saving'], ['income', 'ignored']];

/**
 * What is this for? The suggestion with its Accept, New category…, then every category in its group.
 * @param {App} app
 * @param {Bucket} bucket
 * @param {Category[]} cats
 * @param {(categoryId: string) => void} assign
 * @param {Category|null} suggested the category suggested from the merchant name, marked on its button
 * @param {HTMLElement} el the card
 * @returns {HTMLElement}
 */
function question(app, bucket, cats, assign, suggested, el) {
  const groups = categoryGroups(cats, app.tuning.firstTenKeys ? 10 : 0);
  const pick = (/** @type {{category: Category, key: string|null}} */ { category: c, key }) => {
    const marked = suggested?.id === c.id;
    return h('li', null,
      h('button', {
        type: 'button', class: `pick${marked ? ' suggested' : ''}`, 'data-saves': true, 'data-focus-key': `cat-${c.id}`,
        'aria-keyshortcuts': key, title: categoryHint(c), 'aria-describedby': `cat-hint-${c.id}`,
        onClick: () => assign(c.id),
      }, key ? h('span', { class: 'key' }, key) : null, key ? ' ' : null, h('span', null, c.name),
      marked ? h('span', { class: 'visually-hidden' }, ' Suggested') : null),
      h('span', { hidden: true, id: `cat-hint-${c.id}` }, categoryHint(c)));
  };
  return h('section', { class: 'card question', 'aria-labelledby': 'card-question' },
    h('div', { class: 'ask' },
      h('h3', { id: 'card-question' }, 'What is this for?'),
      suggested && h('p', null, 'Looks like ', h('strong', null, suggested.name), ' ',
        h('button', { type: 'button', 'data-saves': true, 'data-focus-key': 'card-accept', onClick: () => assign(suggested.id) },
          'Accept', h('span', { class: 'visually-hidden' }, ` ${suggested.name}`))),
      h('button', {
        type: 'button', class: 'secondary', 'data-focus-key': 'card-new', 'aria-expanded': ui.newOpen ? 'true' : 'false',
        onClick: () => {
          ui.newOpen = !ui.newOpen;
          app.rerender();
          if (ui.newOpen) focusKey('card-new-name');
        },
      }, 'New category…')),
    ui.newOpen ? newCategoryForm(app, bucket, el) : null,
    h('div', { class: 'category-columns' }, ...COLUMNS.map((ids) => {
      const inColumn = groups.filter((g) => ids.includes(g.id));
      return inColumn.length === 0 ? null : h('div', null, ...inColumn.map((g) => h('div', { role: 'group', 'aria-labelledby': `card-group-${g.id}` },
        h('h4', { id: `card-group-${g.id}` }, g.title),
        h('ul', { class: `picks ${g.id}` }, ...g.items.map(pick)))));
    })));
}

/**
 * Create a category and put this bucket in it, in one save.
 * @param {App} app
 * @param {Bucket} bucket
 * @param {HTMLElement} el the card
 * @returns {HTMLElement}
 */
function newCategoryForm(app, bucket, el) {
  const cancel = () => {
    ui.newOpen = false;
    ui.newError = '';
    app.rerender();
    focusKey('card-new');
  };
  return categoryForm(app, {
    draft: ui.draft, error: ui.newError, keyPrefix: 'card-new', submitLabel: 'Add and use',
    formProps: { class: 'card-form', 'aria-label': 'New category' },
    buttons: [h('button', { type: 'button', class: 'secondary', onClick: cancel }, 'Cancel')],
    scope: el, focusTo: el,
    setError: (message) => { ui.newError = message; },
    save: async (changes, category) => {
      await app.store.apply(combine(changes, setBucketCategory(app.store.state, bucket.id, category.id)));
      Object.assign(ui, { newOpen: false, draft: emptyDraft(), newError: '' });
      app.rerender();
    },
  });
}

/**
 * A titled part of the card, or null when it has nothing to show.
 * @param {string} id
 * @param {string} title
 * @param {HTMLElement[]} items list items
 * @returns {HTMLElement|null}
 */
function part(id, title, items) {
  if (items.length === 0) return null;
  return h('section', { class: 'card', 'aria-labelledby': id },
    h('h3', { id }, title),
    h('ul', { class: 'plain-list' }, ...items));
}

/**
 * Looks related: other buckets sharing a whole word, each with Merge into this….
 * @param {App} app
 * @param {Bucket} bucket
 * @param {Map<string, BucketCount>} counts
 * @returns {HTMLElement|null}
 */
function related(app, bucket, counts) {
  const state = app.store.state;
  const absTotals = new Map([...counts].map(([id, c]) => [id, c.absTotal]));
  const list = relatedBuckets(bucket, state.buckets, absTotals, app.tuning);
  return part('card-related', 'Looks related', list.map((other) => {
    const id = `related-${other.id}`;
    const count = counts.get(other.id);
    const currency = count ? soleCurrency(count.txns) : null;
    const category = state.categories.find((c) => c.id === other.categoryId)?.name ?? 'Uncategorised';
    const text = [shownName(other, app.tuning), count && currency ? formatMoney(count.absTotal, currency) : '', category]
      .filter(Boolean).join(' · ');
    return h('li', null,
      h('span', { id }, text),
      h('div', { class: 'row-actions' }, h('button', {
        type: 'button', class: 'secondary', 'aria-describedby': id, 'data-focus-key': mergeKey(other.id),
        ...onePress(() => {
          ui.merge = { otherId: other.id, draft: { nameFrom: bucket.id, categoryId: bucket.categoryId ?? other.categoryId ?? '' } };
          app.rerender();
        }),
      }, 'Merge into this…')));
  }));
}

/** @param {string} id the other bucket's */
const mergeKey = (id) => `merge-${id}`;

/**
 * The merge dialog for this card's bucket and a related one. It goes in the screen, not the card,
 * whose number keys would pick a category behind it. The card's bucket survives, so the card stays.
 * @param {HTMLElement} root
 * @param {App} app
 * @param {Bucket} bucket
 * @param {{otherId: string, draft: MergeDraft}} merge
 */
function showMergeDialog(root, app, bucket, merge) {
  const other = app.store.state.buckets.find((b) => b.id === merge.otherId);
  if (!other) {
    ui.merge = null;
    return;
  }
  appendMergeDialog(root, app, {
    draft: merge.draft, buckets: [bucket, other], survivorId: bucket.id,
    onCancel: () => {
      ui.merge = null;
      app.rerender();
      focusKey(mergeKey(other.id));
    },
    onSaving: () => {
      ui.merge = null;
      focusKey('card');
    },
    onFailed: () => {
      ui.merge = merge;
      app.rerender();
    },
  });
}

/**
 * Unusual amounts, each with Move to another category… and It's normal.
 * @param {App} app
 * @param {Bucket} bucket
 * @param {Transaction[]} all the whole bucket
 * @param {Category[]} cats in name order, for Move to
 * @param {Save} save
 * @returns {HTMLElement|null}
 */
function unusual(app, bucket, all, cats, save) {
  const list = unusualTransactions(all, app.store.state.overrides, app.tuning);
  return part('card-unusual', 'Unusual amounts', list.map((t) => {
    const id = `unusual-${t.id}`;
    const item = h('li', null,
      h('span', { id }, `${formatDate(t.date)} · `, h('span', { class: 'raw' }, shownText(t.rawText, bucket, app.tuning)), ` · ${absMoney(t)}`),
      h('div', { class: 'row-actions' },
        h('button', {
          type: 'button', class: 'secondary', 'aria-describedby': id, 'data-focus-key': `move-${t.id}`,
          'aria-expanded': ui.moveId === t.id ? 'true' : 'false',
          onClick: () => {
            Object.assign(ui, { moveId: ui.moveId === t.id ? null : t.id, moveTarget: '', moveError: '' });
            app.rerender();
            if (ui.moveId) focusKey(`move-target-${t.id}`);
          },
        }, 'Move to another category…'),
        h('button', {
          type: 'button', class: 'secondary', 'aria-describedby': id, 'data-saves': true, 'data-focus-key': `normal-${t.id}`,
          onClick: () => save(() => dismissUnusual(app.store.state, t.fingerprint)),
        }, "It's normal")));
    if (ui.moveId === t.id) item.append(moveForm(app, t, cats, save));
    return item;
  }));
}

/**
 * Pick a category for one transaction.
 * @param {App} app
 * @param {Transaction} t
 * @param {Category[]} cats in name order
 * @param {Save} save
 * @returns {HTMLElement}
 */
function moveForm(app, t, cats, save) {
  return h('form', {
    class: 'inline-form', novalidate: true,
    onSubmit: (/** @type {Event} */ e) => {
      e.preventDefault();
      if (!cats.some((c) => c.id === ui.moveTarget)) {
        ui.moveError = 'Choose a category.';
        app.rerender();
        focusKey(`move-target-${t.id}`);
        return;
      }
      const target = ui.moveTarget;
      save(() => setCategoryOverride(app.store.state, t.fingerprint, target),
        () => Object.assign(ui, { moveId: null, moveTarget: '', moveError: '' }));
    },
  },
  field('Move to', h('select', {
    'data-focus-key': `move-target-${t.id}`,
    onChange: (/** @type {Event} */ e) => { ui.moveTarget = valueOf(e); },
  },
  h('option', { value: '', selected: ui.moveTarget === '' }, 'Choose a category'),
  ...cats.map((c) => h('option', { value: c.id, selected: c.id === ui.moveTarget }, c.name))), { error: ui.moveError }),
  h('div', { class: 'row-actions' },
    h('button', { type: 'submit', 'data-saves': true }, 'Move'),
    h('button', {
      type: 'button', class: 'secondary',
      onClick: () => {
        Object.assign(ui, { moveId: null, moveError: '' });
        app.rerender();
        focusKey(`move-${t.id}`);
      },
    }, 'Cancel')));
}

/**
 * Repeating amounts, each with Make this its own bucket.
 * @param {App} app
 * @param {Bucket} bucket
 * @param {Transaction[]} all the whole bucket
 * @param {Save} save
 * @returns {HTMLElement|null}
 */
function repeating(app, bucket, all, save) {
  const list = repeatingAmounts(all, app.tuning);
  return part('card-repeating', 'Repeating amounts', list.map((r) => {
    const id = `repeating-${bucket.id}-${r.amountMinor}`;
    const sample = /** @type {Transaction} */ (all.find((t) => t.amountMinor === r.amountMinor));
    const item = h('li', null,
      h('span', { id }, `${absMoney(sample)}, ${r.count} times, ${PERIOD_ADVERB[r.period]}`),
      h('div', { class: 'row-actions' }, h('button', {
        type: 'button', class: 'secondary', 'aria-describedby': id, 'data-focus-key': `repeat-${r.amountMinor}`,
        'aria-expanded': ui.repeatAmount === r.amountMinor ? 'true' : 'false',
        onClick: () => {
          const opening = ui.repeatAmount !== r.amountMinor;
          Object.assign(ui, { repeatAmount: opening ? r.amountMinor : null, repeatName: '', repeatCount: '1', repeatError: null });
          app.rerender();
          if (opening) focusKey('repeat-name');
        },
      }, 'Make this its own bucket')));
    if (ui.repeatAmount === r.amountMinor) item.append(repeatForm(app, bucket, r, save));
    return item;
  }));
}

/**
 * Name the new bucket and say how often the amount is expected, then create the amount rule.
 * @param {App} app
 * @param {Bucket} bucket
 * @param {{amountMinor:number, period:'week'|'month'|'year'}} r
 * @param {Save} save
 * @returns {HTMLElement}
 */
function repeatForm(app, bucket, r, save) {
  /**
   * @param {'name'|'count'} which
   * @param {string} message
   */
  const fail = (which, message) => {
    ui.repeatError = { field: which, message };
    app.rerender();
    focusKey(`repeat-${which}`);
  };
  const errorFor = (/** @type {'name'|'count'} */ which) => (ui.repeatError?.field === which ? ui.repeatError.message : '');
  return h('form', {
    class: 'card-form', novalidate: true, 'aria-label': 'Make this its own bucket',
    onSubmit: (/** @type {Event} */ e) => {
      e.preventDefault();
      const displayName = ui.repeatName.trim();
      if (!displayName) return fail('name', 'Enter a bucket name.');
      const text = ui.repeatCount.trim();
      const count = /^\d+$/.test(text) ? Number(text) : 0;
      if (!(count >= 1 && Number.isSafeInteger(count))) return fail('count', 'Enter a whole number, 1 or more.');
      save(() => createAmountRule(app.store.state, {
        sourceBucketId: bucket.id, amountMinor: r.amountMinor, expected: { count, period: r.period }, displayName,
      }), () => Object.assign(ui, { repeatAmount: null, repeatName: '', repeatCount: '1', repeatError: null }));
    },
  },
  field('Bucket name', h('input', {
    type: 'text', value: ui.repeatName, autocomplete: 'off', 'data-focus-key': 'repeat-name',
    onInput: (/** @type {Event} */ e) => { ui.repeatName = valueOf(e); },
  }), { error: errorFor('name') }),
  field(`Times per ${r.period}`, h('input', {
    type: 'text', class: 'short', inputmode: 'numeric', value: ui.repeatCount, autocomplete: 'off', 'data-focus-key': 'repeat-count',
    onInput: (/** @type {Event} */ e) => { ui.repeatCount = valueOf(e); },
  }), { error: errorFor('count') }),
  h('div', { class: 'row-actions' },
    h('button', { type: 'submit', 'data-saves': true }, 'Make bucket'),
    h('button', {
      type: 'button', class: 'secondary',
      onClick: () => {
        Object.assign(ui, { repeatAmount: null, repeatError: null });
        app.rerender();
        focusKey(`repeat-${r.amountMinor}`);
      },
    }, 'Cancel')));
}

/**
 * Rows an amount rule flagged as extra, each with It belongs there and Keep it here.
 * @param {App} app
 * @param {Bucket} bucket
 * @param {Transaction[]} all the whole bucket
 * @param {Save} save
 * @returns {HTMLElement|null}
 */
function flagged(app, bucket, all, save) {
  const state = app.store.state;
  const list = all.filter((t) => t.flaggedRuleId)
    .sort((a, b) => cmp(a.date, b.date));
  return part('card-flagged', 'Flagged', list.map((t) => {
    const id = `flagged-${t.id}`;
    const rule = state.rules.find((r) => r.id === t.flaggedRuleId);
    const target = rule && state.buckets.find((b) => b.id === rule.bucketId);
    const had = rule && rule.expected.count > 1 ? `${rule.expected.count} payments` : 'a payment';
    const reason = `Matched ${target ? shownName(target, app.tuning) : 'an amount rule'}, but it already had ${had} this ${rule?.expected.period ?? 'month'}.`;
    return h('li', null,
      h('div', { id },
        h('span', null, `${formatDate(t.date)} · `, h('span', { class: 'raw' }, shownText(t.rawText, bucket, app.tuning)), ` · ${absMoney(t)}`),
        h('p', null, reason)),
      h('div', { class: 'row-actions' },
        h('button', {
          type: 'button', class: 'secondary', 'aria-describedby': id, 'data-saves': true, 'data-focus-key': `flag-rule-${t.id}`,
          onClick: () => save(() => resolveFlag(app.store.state, t.fingerprint, 'rule')),
        }, 'It belongs there'),
        h('button', {
          type: 'button', class: 'secondary', 'aria-describedby': id, 'data-saves': true, 'data-focus-key': `flag-source-${t.id}`,
          onClick: () => save(() => resolveFlag(app.store.state, t.fingerprint, 'source')),
        }, 'Keep it here')));
  }));
}
