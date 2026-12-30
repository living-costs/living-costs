// Shared form pieces for the screens: labels, a labelled field, focus by key, and the New
// category form used on the Categories screen and the categorise card.

/** @import {App} from '../main.js' */
/** @import {Category, CategoryKind, BudgetType, Changes} from '../types.js' */
import { h } from '../dom.js';
import { createCategory, isBudgeted } from '../categories.js';
import { whileSaving } from './saving.js';

/** @type {Record<CategoryKind, string>} */
export const KIND_LABELS = { spend: 'Spend', income: 'Income', contribution: 'Contribution', saving: 'Saving', transfer: 'Transfer', ignore: 'Ignore' };
/** The kind as a word in running text, such as "Spending · Fixed". */
/** @type {Record<CategoryKind, string>} */
export const KIND_WORDS = { spend: 'Spending', income: 'Income', contribution: 'Contribution', saving: 'Saving', transfer: 'Transfer', ignore: 'Ignore' };
/** @type {Record<BudgetType, string>} */
export const BUDGET_LABELS = { fixed: 'Fixed', variable: 'Variable', annual: 'Annual', oneoff: 'One-off' };

const HINT = {
  fixed: "each charge's latest amount, as often as charged, ÷ 12",
  variable: 'the median month',
  annual: "the year's total ÷ 12",
  oneoff: 'shown separately, not in your typical month',
};

/**
 * What putting something in this category does to the budget, for a tooltip and description.
 * @param {Category} category
 * @returns {string}
 */
export function categoryHint(category) {
  if (category.kind === 'transfer') return 'Transfer: not counted';
  if (category.kind === 'ignore') return 'Ignore: not counted';
  const type = category.budgetType ?? 'variable';
  return `${KIND_WORDS[category.kind]} · ${BUDGET_LABELS[type]}: ${HINT[type]}`;
}

/**
 * The element within `root` whose data-focus-key is `key`, if there is one.
 * @param {string} key
 * @param {ParentNode} [root]
 * @returns {HTMLElement|undefined}
 */
export function keyed(key, root = document) {
  const el = [...root.querySelectorAll('[data-focus-key]')]
    .find((e) => e instanceof HTMLElement && e.dataset.focusKey === key);
  return el instanceof HTMLElement ? el : undefined;
}

/**
 * Focus the element whose data-focus-key is `key`, if there is one.
 * @param {string} key
 */
export function focusKey(key) {
  keyed(key)?.focus();
}

/**
 * @param {number} n
 * @param {string} one
 * @param {string} many
 */
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** @param {Event} e */
export const valueOf = (e) => /** @type {HTMLInputElement|HTMLSelectElement} */ (e.target).value;

/**
 * Show a dialog as modal once it is in the document: now if it is, otherwise after the caller
 * has finished appending (a screen is built detached, then attached). Does nothing if it is
 * already modal or never gets attached.
 * @param {HTMLElement} dialog
 */
export function showModalWhenConnected(dialog) {
  const show = () => { if (dialog.isConnected && !dialog.matches(':modal')) /** @type {HTMLDialogElement} */ (dialog).showModal(); };
  if (dialog.isConnected) show(); else queueMicrotask(show);
}

/**
 * Fixed text that explains how a screen or control works, styled apart from status text (text
 * about the user's data, such as counts), which stays a plain paragraph.
 * @param {string} text
 * @param {Record<string, unknown>} [props]
 * @returns {HTMLElement}
 */
export const help = (text, props = {}) => h('p', { ...props, class: 'help' }, text);

/**
 * A dropdown in the box that draws its chevron (a select can't have one of its own in CSS).
 * field() does this itself.
 * @param {HTMLElement} select
 * @returns {HTMLElement}
 */
export const selectBox = (select) => h('span', { class: 'select-box' }, select);

let seq = 0;

/**
 * A control with its label above it, linked by id (not by nesting, so a select's options stay out
 * of its name). An optional hint and error are linked with aria-describedby. `quiet` keeps the
 * label for screen readers only, where the control shows what it is for.
 * @param {string|HTMLElement} label
 * @param {HTMLElement} control
 * @param {{hint?: string, error?: string, quiet?: boolean}} [extra]
 * @returns {HTMLElement}
 */
export function field(label, control, { hint, error, quiet } = {}) {
  const id = `f${++seq}`;
  control.id = id;
  const hintEl = hint ? help(hint, { id: `${id}-hint` }) : null;
  const errorEl = error ? h('p', { class: 'error', id: `${id}-error` }, error) : null;
  const described = [errorEl?.id, hintEl?.id].filter(Boolean).join(' ');
  if (described) control.setAttribute('aria-describedby', described);
  if (error) control.setAttribute('aria-invalid', 'true');
  return h('div', { class: 'field' }, h('label', { for: id, class: quiet ? 'visually-hidden' : null }, label),
    control.tagName === 'SELECT' ? selectBox(control) : control, hintEl, errorEl);
}

/**
 * Listeners for a button whose row goes when it is pressed, putting the next row's button under
 * the pointer and in focus. The second click of a double click, or a held Enter, would press that
 * one too, unseen, so both are ignored.
 * @param {() => unknown} press
 * @returns {{onClick: (e: MouseEvent) => void, onKeydown: (e: KeyboardEvent) => void}}
 */
export const onePress = (press) => ({
  onClick: (e) => { if (e.detail <= 1) press(); },
  onKeydown: (e) => { if (e.key === 'Enter' && e.repeat) e.preventDefault(); },
});

/**
 * A button that opens the browser's file chooser, in place of Chrome's own file control. The
 * input stays hidden and does the choosing; `label` names it.
 * @param {{label: string, button: string, props: Record<string, unknown>, main?: boolean}} o
 *   props: for the file input, except `data-focus-key`, which goes on the button. main: the
 *   screen's main action, so solid.
 * @returns {HTMLElement}
 */
export function filePicker({ label, button, props, main = false }) {
  const { 'data-focus-key': key, ...rest } = props;
  const input = h('input', { ...rest, type: 'file', hidden: true, 'aria-label': label });
  return h('div', { class: 'file-picker' }, input,
    h('button', { type: 'button', class: main ? null : 'secondary', 'data-focus-key': key, onClick: () => input.click() }, button));
}

/**
 * A checkbox with its label beside it, and an optional hint below the label linked with
 * aria-describedby.
 * @param {string} label
 * @param {HTMLElement} checkbox
 * @param {{hint?: string}} [extra]
 * @returns {HTMLElement}
 */
export function checkboxField(label, checkbox, { hint } = {}) {
  const id = `f${++seq}`;
  const hintEl = hint ? help(hint, { id: `${id}-hint` }) : null;
  if (hintEl) checkbox.setAttribute('aria-describedby', hintEl.id);
  return h('div', { class: 'field' }, h('label', { class: 'choice' }, checkbox, label), hintEl);
}

/**
 * One option per label, with `current` selected.
 * @param {Record<string, string>} labels
 * @param {string|undefined} current
 * @returns {HTMLElement[]}
 */
export const options = (labels, current) => Object.entries(labels)
  .map(([value, text]) => h('option', { value, selected: value === current }, text));

/** @typedef {{name: string, kind: CategoryKind, budgetType: BudgetType}} CategoryDraft */

/** @returns {CategoryDraft} */
export const emptyDraft = () => ({ name: '', kind: 'spend', budgetType: 'variable' });

/**
 * The New category form: Name, Kind and Budget type (hidden for kinds without one).
 * On submit it builds the category with createCategory. An invalid one goes to `setError`, and
 * focus returns to Name. A valid one goes to `save`, which applies it and then clears the
 * caller's draft, so input survives a failed or skipped save.
 * @param {App} app
 * @param {{draft: CategoryDraft, error: string, setError(message: string): void,
 *   save(changes: Changes, category: Category): Promise<void>,
 *   keyPrefix: string, submitLabel: string, formProps?: Record<string, unknown>,
 *   buttons?: HTMLElement[], scope?: HTMLElement, focusTo?: HTMLElement}} opts
 *   keyPrefix: data-focus-key prefix for the controls (`<prefix>-name`, `-kind`, `-budget`, `-add`).
 *   scope and focusTo: passed to whileSaving; they default to the form and the Name field.
 * @returns {HTMLElement}
 */
export function categoryForm(app, opts) {
  const d = opts.draft;
  const p = opts.keyPrefix;
  const nameInput = h('input', {
    type: 'text', value: d.name, autocomplete: 'off', 'data-focus-key': `${p}-name`,
    onInput: (/** @type {Event} */ e) => { d.name = valueOf(e); },
  });
  const budgetField = field('Budget type', h('select', {
    'data-focus-key': `${p}-budget`,
    onChange: (/** @type {Event} */ e) => { d.budgetType = /** @type {BudgetType} */ (valueOf(e)); },
  }, ...options(BUDGET_LABELS, d.budgetType)));
  budgetField.hidden = !isBudgeted(d.kind);

  const form = h('form', {
    novalidate: true, ...opts.formProps,
    onSubmit: (/** @type {Event} */ e) => {
      e.preventDefault();
      whileSaving(opts.scope ?? form, async () => {
        const result = createCategory(app.store.state, {
          name: d.name, kind: d.kind, ...(isBudgeted(d.kind) ? { budgetType: d.budgetType } : {}),
        });
        if ('error' in result) {
          opts.setError(result.error);
          app.rerender();
          focusKey(`${p}-name`);
          return;
        }
        await opts.save(result, /** @type {Category} */ (result.put?.categories?.[0]));
      }, opts.focusTo ?? nameInput);
    },
  },
  field('Name', nameInput, { error: opts.error }),
  field('Kind', h('select', {
    'data-focus-key': `${p}-kind`,
    onChange: (/** @type {Event} */ e) => {
      d.kind = /** @type {CategoryKind} */ (valueOf(e));
      budgetField.hidden = !isBudgeted(d.kind);
    },
  }, ...options(KIND_LABELS, d.kind))),
  budgetField,
  h('div', { class: 'actions' },
    h('button', { type: 'submit', 'data-focus-key': `${p}-add`, 'data-saves': true }, opts.submitLabel),
    ...(opts.buttons ?? [])));
  return form;
}
