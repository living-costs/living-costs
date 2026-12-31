// Transfers screen, one section at a time: suggested transfer pairs to confirm or reject, confirmed
// and rejected pairs with Undo, and cards you don't import, which are placeholder accounts, with a
// form to add one.
//
// A pair reads from the money out to the money in. Confirm all confirms exactly the suggestions on
// screen when it is clicked, in one save. After a pair's action removes it, focus goes to the same
// button on the next pair, else the previous pair, else the section heading.

/** @import {App} from '../main.js' */
/** @import {Transaction, TransferPair, Changes} from '../types.js' */
/** @import {Suggestion} from '../transfers.js' */
import { h } from '../dom.js';
import { shownName, shownText } from '../bucket-name.js';
import { suggestPairs, decidePair, unpair, markPlaceholder } from '../transfers.js';
import { combine } from '../changes.js';
import { formatMoney, currenciesOf } from '../money.js';
import { cmp, compareNames } from '../order.js';
import { formatDate } from '../dates.js';
import { whileSaving } from './saving.js';
import { field, focusKey, help, keyed, onePress, plural, valueOf } from './form.js';
import { sectionTabs } from './section-tabs.js';

/** The Add a card you don't import form. Not saved; it survives redraws until reset(). */
const form = {
  bucketId: '',
  cardName: '',
  /** @type {{bucket?: string, name?: string}} */
  errors: {},
  /** Confirmation of the last card added, read out by the status line. */
  status: '',
};

/** @typedef {'suggested'|'confirmed'|'rejected'|'cards'} SectionId */

/** The section on show. @type {SectionId} */
let section = 'suggested';

/** Start the form afresh. */
function resetForm() {
  form.bucketId = '';
  form.cardName = '';
  form.errors = {};
  form.status = '';
}

/** Entering the screen from the nav goes back to Suggested and starts the form afresh. */
export function reset() {
  section = 'suggested';
  resetForm();
}

/**
 * @param {HTMLElement} root
 * @param {App} app
 * @returns {void}
 */
export function render(root, app) {
  const suggestions = suggestPairs(app.store.state, app.tuning).sort(suggestionOrder);
  const count = suggestions.length;
  const sections = {
    suggested: () => suggestedSection(app, suggestions),
    confirmed: () => decidedSection(app, {
      status: 'confirmed', id: 'confirmed', title: 'Confirmed transfers',
      intro: 'Left out of spending and income. Undo puts a pair back.',
    }),
    rejected: () => decidedSection(app, {
      status: 'rejected', id: 'rejected', title: 'Not transfers',
      intro: "Pairs you've said aren't transfers. Undo forgets that, so a pair may be suggested again.",
    }),
    cards: () => cardsSection(app),
  };
  root.append(
    h('h2', { tabindex: '-1' }, 'Transfers'),
    sectionTabs({
      label: 'Transfers sections', prefix: 'transfers', current: section,
      sections: [
        { id: 'suggested', label: 'Suggested', count, name: `Suggested, ${plural(count, 'suggestion', 'suggestions')}` },
        { id: 'confirmed', label: 'Confirmed' },
        { id: 'rejected', label: 'Not transfers' },
        { id: 'cards', label: "Cards you don't import" },
      ],
      onPick: (id) => {
        section = /** @type {SectionId} */ (id);
        resetForm();
        app.rerender();
      },
    }),
    sections[section](),
    h('details', { class: 'help-group' },
      h('summary', null, 'How do transfers count?'),
      help('Money moving between your own accounts is neither spending nor income, so confirmed transfers are left out of every total. Transfers to or from a Savings account count in Savings.')));
}

/**
 * One side of a pair: account, description and date. A side whose transaction is no longer
 * imported says so instead.
 * @param {Transaction|undefined} t
 * @param {App} app
 * @param {Map<string, string>} accounts account names by id
 * @returns {HTMLElement}
 */
function side(t, app, accounts) {
  if (!t) return h('div', { class: 'side muted' }, 'Not in your imported statements');
  return h('div', { class: 'side' },
    h('strong', null, accounts.get(t.accountId) ?? ''),
    h('span', { class: 'raw' }, shownText(t.rawText, app.store.state.buckets.find((b) => b.id === t.bucketId), app.tuning)),
    h('span', { class: 'detail' }, formatDate(t.date)));
}

/**
 * A pair as a list item: from side, amount, to side, then its buttons.
 * @param {Transaction|undefined} a
 * @param {Transaction|undefined} b
 * @param {App} app
 * @param {Map<string, string>} accounts
 * @param {...HTMLElement} actions
 * @returns {HTMLElement}
 */
function pairItem(a, b, app, accounts, ...actions) {
  const t = a ?? b;
  return h('li', null,
    side(a, app, accounts),
    h('div', { class: 'amount' },
      h('strong', null, t ? formatMoney(Math.abs(t.amountMinor), t.currency) : ''),
      h('span', { 'aria-hidden': 'true' }, '→'), h('span', { class: 'visually-hidden' }, ' to ')),
    side(b, app, accounts),
    h('div', { class: 'row-actions' }, ...actions));
}

/**
 * Words for a pair, used in its buttons' names: "£300.00 from Bank A current to Credit card, 18/11/2025".
 * @param {Transaction|undefined} a
 * @param {Transaction|undefined} b
 * @param {Map<string, string>} accounts
 * @returns {string}
 */
function pairWords(a, b, accounts) {
  const t = a ?? b;
  if (!t) return 'a pair no longer imported';
  const amount = formatMoney(Math.abs(t.amountMinor), t.currency);
  const from = a ? accounts.get(a.accountId) ?? '' : 'an account no longer imported';
  const to = b ? accounts.get(b.accountId) ?? '' : 'an account no longer imported';
  return `${amount} from ${from} to ${to}, ${formatDate(t.date)}`;
}

/**
 * The key to focus after the pair at `i` goes: the same button on the next pair, else the
 * previous pair, else `fallback`.
 * @param {string[]} keys that button's key on every pair, in order
 * @param {number} i
 * @param {string} fallback
 * @returns {string}
 */
const nextFocus = (keys, i, fallback) => keys[i + 1] ?? keys[i - 1] ?? fallback;

/** By From date, then fingerprint. */
const suggestionOrder = (/** @type {Suggestion} */ x, /** @type {Suggestion} */ y) => cmp(x.a.date, y.a.date)
  || cmp(x.a.fingerprint, y.a.fingerprint);

/**
 * A section's card. The section's tab shows its title, so the heading is for screen readers and
 * for focus after a pair's last button goes.
 * @param {string} id prefix for the heading id and focus key (`<id>-heading`)
 * @param {string} title
 * @returns {{card: HTMLElement, heading: HTMLElement, headingId: string}}
 */
function sectionCard(id, title) {
  const headingId = `${id}-heading`;
  const heading = h('h3', { id: headingId, class: 'visually-hidden', tabindex: '-1', 'data-focus-key': headingId }, title);
  return { card: h('section', { class: 'card', 'aria-labelledby': headingId }, heading), heading, headingId };
}

/**
 * @param {App} app
 * @param {Suggestion[]} shown
 * @returns {HTMLElement}
 */
function suggestedSection(app, shown) {
  const state = app.store.state;
  const { card, heading, headingId } = sectionCard('suggested', 'Suggested transfers');
  if (shown.length === 0) {
    card.append(h('p', null, state.transactions.length === 0
      ? 'Nothing imported yet.'
      : 'No suggestions. There are no undecided matching amounts between your accounts.'));
    return card;
  }
  const accounts = new Map(state.accounts.map((a) => [a.id, a.name]));
  const confirmKeys = shown.map((s) => `transfer-confirm-${s.a.fingerprint}`);
  const rejectKeys = shown.map((s) => `transfer-reject-${s.a.fingerprint}`);

  /**
   * @param {HTMLElement} scope
   * @param {() => Changes} build
   * @param {string} focus
   */
  const save = (scope, build, focus) => whileSaving(scope, () => app.store.apply(build()), keyed(focus) ?? heading);

  card.append(
    h('div', { class: 'titlebar' },
      help(`The same amount left one account and reached another within ${plural(app.tuning.transactionMatchDays, 'day', 'days')}.`),
      h('button', {
        type: 'button', 'data-saves': true, 'data-focus-key': 'transfers-confirm-all',
        onClick: () => save(card, () => combine(...shown.map((s) => decidePair(s.a, s.b, 'confirmed'))), headingId),
      }, shown.length > 1 ? `Confirm all ${shown.length}` : 'Confirm all')),
    h('ul', { class: 'pairs', 'aria-labelledby': headingId }, ...shown.map((s, i) => {
      const words = pairWords(s.a, s.b, accounts);
      const item = pairItem(s.a, s.b, app, accounts,
        h('button', {
          type: 'button', class: 'secondary', 'data-saves': true, 'data-focus-key': confirmKeys[i], 'aria-label': `Confirm ${words}`,
          ...onePress(() => save(item, () => decidePair(s.a, s.b, 'confirmed'), nextFocus(confirmKeys, i, headingId))),
        }, 'Confirm'),
        h('button', {
          type: 'button', class: 'link', 'data-saves': true, 'data-focus-key': rejectKeys[i],
          'aria-label': `Not a transfer: ${words}`,
          ...onePress(() => save(item, () => decidePair(s.a, s.b, 'rejected'), nextFocus(rejectKeys, i, headingId))),
        }, 'Not a transfer'));
      return item;
    })));
  return card;
}

/**
 * A list of decided pairs with one status, each with an Undo button that forgets the decision.
 * Confirmed transfers and Not transfers share it.
 * @param {App} app
 * @param {{status: TransferPair['status'], id: string, title: string, intro: string}} opts
 *   id: prefix for the heading id and focus key (`<id>-heading`).
 * @returns {HTMLElement}
 */
function decidedSection(app, { status, id, title, intro }) {
  const state = app.store.state;
  const { card, heading, headingId } = sectionCard(id, title);
  card.append(help(intro));
  const byFingerprint = new Map(state.transactions.map((t) => [t.fingerprint, t]));
  /** @type {{pair: TransferPair, a: Transaction|undefined, b: Transaction|undefined, date: string}[]} */
  const rows = [...state.transferPairs.values()].filter((p) => p.status === status).map((pair) => {
    const a = byFingerprint.get(pair.fingerprintA);
    const b = byFingerprint.get(pair.fingerprintB);
    return { pair, a, b, date: a?.date ?? b?.date ?? '' };
  }).sort((x, y) => cmp(x.date, y.date) || cmp(x.pair.key, y.pair.key));
  if (rows.length === 0) {
    card.append(h('p', null, 'None yet.'));
    return card;
  }
  const accounts = new Map(state.accounts.map((a) => [a.id, a.name]));
  const keys = rows.map((r) => `transfer-undo-${r.pair.key}`);
  card.append(h('ul', { class: 'pairs', 'aria-labelledby': headingId }, ...rows.map(({ pair, a, b }, i) => {
    const item = pairItem(a, b, app, accounts, h('button', {
      type: 'button', class: 'link', 'data-saves': true, 'data-focus-key': keys[i],
      'aria-label': `Undo ${pairWords(a, b, accounts)}`,
      ...onePress(() => whileSaving(item, () => app.store.apply(unpair(pair.key)),
        keyed(nextFocus(keys, i, headingId)) ?? heading)),
    }, 'Undo'));
    return item;
  })));
  return card;
}

/**
 * @param {App} app
 * @returns {HTMLElement}
 */
function cardsSection(app) {
  const state = app.store.state;
  const { card, headingId } = sectionCard('cards', "Cards you don't import");
  card.append(help('Repayments to these cards count as spending, in a "(not itemised)" category, '
    + "until you import the card's statements and confirm the repayments as transfers."));
  const buckets = new Map(state.buckets.map((b) => [b.id, b]));
  const placeholders = state.accounts.filter((a) => a.kind === 'placeholder');
  if (placeholders.length === 0) {
    card.append(h('p', null, 'None yet.'));
  } else {
    card.append(h('table', { 'aria-labelledby': headingId },
      h('thead', null, h('tr', null,
        h('th', { scope: 'col' }, 'Card'), h('th', { scope: 'col' }, 'Repayment bucket'), h('th', { scope: 'col' }, 'Currency'))),
      h('tbody', null, ...placeholders.map((a) => h('tr', null,
        h('th', { scope: 'row' }, a.name),
        h('td', null, a.repaymentBucketIds.map((id) => {
          const bucket = buckets.get(id);
          return bucket ? shownName(bucket, app.tuning) : 'A bucket that no longer exists';
        }).join(', ')),
        h('td', null, a.currency))))));
  }
  card.append(addCardForm(app));
  return card;
}

/**
 * Add a card you don't import: Repayment bucket and Card name.
 * @param {App} app
 * @returns {HTMLElement}
 */
function addCardForm(app) {
  const state = app.store.state;
  const linked = new Set(state.accounts.flatMap((a) => a.repaymentBucketIds));
  const choices = state.buckets.filter((b) => !linked.has(b.id))
    .sort((a, b) => compareNames(a.displayName, b.displayName) || cmp(a.id, b.id));
  if (form.bucketId && !choices.some((b) => b.id === form.bucketId)) form.bucketId = '';

  const bucketSelect = h('select', {
    'data-focus-key': 'card-bucket',
    onChange: (/** @type {Event} */ e) => { form.bucketId = valueOf(e); },
  },
  h('option', { value: '', selected: form.bucketId === '' }, 'Choose a bucket'),
  ...choices.map((b) => h('option', { value: b.id, selected: b.id === form.bucketId }, shownName(b, app.tuning))));
  const nameInput = h('input', {
    type: 'text', value: form.cardName, autocomplete: 'off', 'data-focus-key': 'card-name',
    onInput: (/** @type {Event} */ e) => { form.cardName = valueOf(e); },
  });

  const el = h('form', {
    novalidate: true, 'aria-labelledby': 'add-card-heading',
    onSubmit: (/** @type {Event} */ e) => {
      e.preventDefault();
      whileSaving(el, async () => {
        /** @type {{bucket?: string, name?: string}} */
        const errors = {};
        const cardName = form.cardName.trim();
        const currencies = form.bucketId
          ? currenciesOf(app.store.state.transactions.filter((t) => t.bucketId === form.bucketId)) : [];
        if (!form.bucketId) errors.bucket = 'Choose the bucket your repayments to this card are in.';
        else if (currencies.length === 0) errors.bucket = "This bucket has no transactions, so its currency isn't known.";
        else if (currencies.length > 1) errors.bucket = `This bucket has transactions in more than one currency (${currencies.join(', ')}). Choose a bucket in one currency.`;
        if (!cardName) errors.name = "Enter the card's name.";
        form.errors = errors;
        form.status = '';
        if (errors.bucket || errors.name) {
          app.rerender();
          focusKey(errors.bucket ? 'card-bucket' : 'card-name');
          return;
        }
        await app.store.apply(markPlaceholder(app.store.state, { bucketId: form.bucketId, cardName, currency: currencies[0] }));
        resetForm();
        form.status = `Added ${cardName}.`;
        app.rerender();
      }, bucketSelect);
    },
  },
  h('h4', { id: 'add-card-heading' }, "Add a card you don't import"),
  h('div', { class: 'add-row' },
  field('Repayment bucket', bucketSelect, {
    hint: 'The bucket that holds your repayments to the card. It moves to a new "(not itemised)" spend category.',
    error: form.errors.bucket,
  }),
  field('Card name', nameInput, { error: form.errors.name }),
  h('button', { type: 'submit', class: 'secondary', 'data-saves': true, 'data-focus-key': 'card-add' }, 'Add card')),
  h('p', { role: 'status' }, form.status));
  return el;
}
