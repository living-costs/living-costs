// Categories screen: a table of categories by kind (kind and budget type change in place), inline
// rename, delete with reassignment when the category is in use, and a New category form. A category with
// something in it opens by its name into the explorer (category-explorer.js) in place of the table.

/** @import {App} from '../main.js' */
/** @import {Category, CategoryKind, BudgetType, Changes} from '../types.js' */
import { h } from '../dom.js';
import { whileSaving } from './saving.js';
import {
  KIND_LABELS, BUDGET_LABELS, focusKey, keyed, plural, valueOf, field, help, options, selectBox, emptyDraft, categoryForm,
} from './form.js';
import {
  KINDS, NOT_ITEMISED_TITLE, isBudgeted, isNotItemised, updateCategory, deleteCategory, orderedCategories, sortedCategories,
  categoryUseCount,
} from '../categories.js';
import { openableCategoryIds } from '../explore.js';
import { renderCategoryExplorer, reset as resetExplorer, openKey } from './category-explorer.js';
import { showing, back } from './subview.js';

/**
 * Screen state that is not saved: the new-category draft, the row being renamed or deleted,
 * and any error to show. It survives redraws caused by store changes.
 */
const ui = {
  newOpen: false,
  draft: emptyDraft(),
  createError: '',
  guideOpen: false,
  /** @type {string|null} */
  renameId: null,
  renameValue: '',
  renameError: '',
  /** @type {string|null} */
  deleteId: null,
  deleteTarget: '',
  deleteError: '',
  rowError: '',
  /** @type {string|null} the category open in the explorer */
  openId: null,
};

/**
 * Entering the screen from the nav shows the table, not a category opened earlier. Redraws after
 * a store change do not call this, so they stay in the category.
 */
export function reset() {
  ui.openId = null;
  ui.newOpen = false;
  ui.createError = '';
  resetExplorer();
}

/**
 * Save valid changes, or show the error above the table.
 * @param {App} app
 * @param {Changes | {error: string}} result
 */
function commit(app, result) {
  if ('error' in result) {
    ui.rowError = result.error;
    app.rerender();
    return;
  }
  ui.rowError = '';
  app.store.apply(result);
}

/**
 * @param {HTMLElement} root
 * @param {App} app
 * @returns {void}
 */
export function render(root, app) {
  const openId = ui.openId;
  if (openId && app.store.state.categories.some((c) => c.id === openId)) {
    root.append(h('h2', { tabindex: '-1' }, 'Categories'));
    // Browser back closes the view too, so closing resets it here, not only in its Back button.
    showing(() => {
      ui.openId = null;
      resetExplorer();
      app.rerender();
      // The category may have nothing left in it, then the heading is the place to land.
      if (keyed(openKey(openId))) focusKey(openKey(openId));
      else root.querySelector('h2')?.focus();
    });
    renderCategoryExplorer(root, app, openId, back);
    return;
  }
  if (openId) reset();
  const list = orderedCategories(app.store.state);
  if (ui.renameId && !list.some((c) => c.id === ui.renameId)) ui.renameId = null;
  if (ui.deleteId && !list.some((c) => c.id === ui.deleteId)) ui.deleteId = null;
  const deleting = list.find((c) => c.id === ui.deleteId);

  root.append(h('div', { class: 'titlebar' },
    h('h2', { tabindex: '-1' }, 'Categories'),
    h('button', {
      type: 'button', class: ui.newOpen ? 'secondary' : null, 'data-focus-key': 'new-open', 'aria-expanded': ui.newOpen ? 'true' : 'false',
      onClick: () => {
        if (ui.newOpen) return closeNew(app);
        ui.newOpen = true;
        app.rerender();
        focusKey('new-name');
      },
    }, 'New category…')));
  if (ui.newOpen) root.append(newForm(app));
  root.append(h('div', { class: 'help-group' }, help('Open a category to see what is in it.'), guide(app)));
  if (ui.rowError) root.append(h('p', { class: 'error', role: 'alert' }, ui.rowError));
  root.append(table(app, list));
  if (deleting) root.append(deletePanel(app, deleting, sortedCategories(app.store.state)));
}

/**
 * A panel of help text: a small heading, then each name above what it means.
 * @param {string} id
 * @param {string} title
 * @param {string|null} qualifier Shown after the title, such as which kinds it applies to.
 * @param {[string, string][]} rows
 * @returns {HTMLElement}
 */
function guidePanel(id, title, qualifier, rows) {
  return h('section', { class: 'guide', 'aria-labelledby': id },
    h('h3', { id }, title, qualifier ? h('span', { class: 'qualifier' }, qualifier) : null),
    h('dl', null, ...rows.map(([name, text]) => h('div', null, h('dt', null, name), h('dd', null, text)))));
}

/**
 * What each kind and budget type means, folded until asked for. Thresholds come from tuning, so
 * the text stays true when the owner changes them.
 * @param {App} app
 * @returns {HTMLElement}
 */
function guide(app) {
  const { variableRange: [lo, hi] } = app.tuning;
  return h('details', {
    open: ui.guideOpen,
    onToggle: (/** @type {Event} */ e) => { ui.guideOpen = /** @type {HTMLDetailsElement} */ (e.target).open; },
  }, h('summary', null, 'What do kind and budget type mean?'),
  h('div', { class: 'guides' }, guidePanel('kinds-heading', 'Kinds', null, [
    [KIND_LABELS.spend, 'Part of Regular spending. Refunds reduce it.'],
    [KIND_LABELS.income, 'Salary and other earnings.'],
    [KIND_LABELS.contribution, "Money someone else pays towards shared costs. It reduces your share and isn't income."],
    [KIND_LABELS.saving, 'Money set aside. Shown as saved, under Remaining. If you import the savings account, choose Savings as its kind on Accounts so transfers to it count.'],
    [KIND_LABELS.transfer, 'Between your own accounts, and card repayments. Not counted.'],
    [KIND_LABELS.ignore, "Anything else you don't want counted. Shown as ignored, under Remaining."],
  ]),
  guidePanel('budget-types-heading', 'Budget types', 'Spend, Income, Contribution and Saving only', [
    [BUDGET_LABELS.fixed, "Each charge's latest amount, such as rent. Open the category on Typical month to mark a charge Stopped."],
    [BUDGET_LABELS.variable, `The median month, such as groceries, with a typical range between percentiles ${lo} and ${hi}.`],
    [BUDGET_LABELS.annual, 'The yearly total divided by 12, such as insurance.'],
    [BUDGET_LABELS.oneoff, 'Not expected again. Listed separately, outside regular spending.'],
  ])));
}

/**
 * @param {App} app
 * @param {Category[]} list
 * @returns {HTMLElement}
 */
function table(app, list) {
  const openable = openableCategoryIds(app.store.state);
  // One section for each kind, with cards not itemised apart from the rest of Spend.
  /** @type {[title: string, items: Category[]][]} */
  const sections = KINDS.map((kind) => [KIND_LABELS[kind], list.filter((c) => c.kind === kind && !isNotItemised(c))]);
  sections.splice(KINDS.indexOf('spend') + 1, 0, [NOT_ITEMISED_TITLE, list.filter(isNotItemised)]);
  return h('section', { class: 'card', 'aria-labelledby': 'categories-heading' },
    h('h3', { id: 'categories-heading', class: 'visually-hidden' }, 'Your categories'),
    h('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-labelledby': 'categories-heading' },
      h('table', { class: 'categories', 'aria-labelledby': 'categories-heading' },
        h('thead', null, h('tr', null,
          h('th', { scope: 'col' }, 'Name'), h('th', { scope: 'col' }, 'Kind'),
          h('th', { scope: 'col' }, 'Budget type'), h('th', { scope: 'col' }, 'Actions'))),
        ...sections.map(([title, items]) => (items.length === 0 ? null : h('tbody', null,
          h('tr', { class: 'group' }, h('th', { scope: 'rowgroup', colspan: '4' }, title)),
          ...items.map((c) => row(app, c, openable.has(c.id)))))))));
}

/**
 * @param {App} app
 * @param {Category} c
 * @param {boolean} openable something counts as the category, so its name opens it
 * @returns {HTMLElement}
 */
function row(app, c, openable) {
  const kind = selectBox(h('select', {
    'aria-label': `Kind for ${c.name}`, 'data-focus-key': `kind-${c.id}`,
    onChange: (/** @type {Event} */ e) => {
      const next = /** @type {CategoryKind} */ (valueOf(e));
      /** @type {{kind: CategoryKind, budgetType?: BudgetType}} */
      const patch = { kind: next };
      if (isBudgeted(next) && !c.budgetType) patch.budgetType = 'variable';
      commit(app, updateCategory(app.store.state, c.id, patch));
    },
  }, ...options(KIND_LABELS, c.kind)));

  const budget = isBudgeted(c.kind) ? selectBox(h('select', {
    'aria-label': `Budget type for ${c.name}`, 'data-focus-key': `budget-${c.id}`,
    onChange: (/** @type {Event} */ e) => commit(app, updateCategory(app.store.state, c.id, { budgetType: /** @type {BudgetType} */ (valueOf(e)) })),
  }, ...options(BUDGET_LABELS, c.budgetType))) : h('span', { class: 'muted' }, 'None');

  return h('tr', null,
    h('th', { scope: 'row' }, ui.renameId === c.id ? renameForm(app, c) : openable ? h('button', {
      type: 'button', class: 'link name', 'data-focus-key': openKey(c.id),
      onClick: () => {
        Object.assign(ui, { openId: c.id, renameId: null, deleteId: null });
        app.rerender();
        focusKey('explore-heading');
      },
    }, c.name) : c.name),
    h('td', null, kind),
    h('td', null, budget),
    h('td', null, h('div', { class: 'row-actions' },
      h('button', {
        type: 'button', class: 'link', 'aria-label': `Rename ${c.name}`, 'data-focus-key': `rename-${c.id}`,
        onClick: () => {
          Object.assign(ui, { renameId: c.id, renameValue: c.name, renameError: '', deleteId: null });
          app.rerender();
          focusKey(`rename-input-${c.id}`);
        },
      }, 'Rename'),
      h('button', {
        type: 'button', class: 'link danger', 'aria-label': `Delete ${c.name}`, 'data-focus-key': `delete-${c.id}`,
        onClick: () => {
          Object.assign(ui, { deleteId: c.id, deleteTarget: '', deleteError: '', renameId: null });
          app.rerender();
          focusKey('delete-heading');
        },
      }, 'Delete'))));
}

/**
 * @param {App} app
 * @param {Category} c
 * @returns {HTMLElement}
 */
function renameForm(app, c) {
  const cancel = () => {
    ui.renameId = null;
    app.rerender();
    focusKey(`rename-${c.id}`);
  };
  const errorId = `rename-error-${c.id}`;
  return h('form', {
    class: 'inline-form', novalidate: true,
    onSubmit: (/** @type {Event} */ e) => {
      e.preventDefault();
      const result = updateCategory(app.store.state, c.id, { name: ui.renameValue });
      if ('error' in result) {
        ui.renameError = result.error;
        app.rerender();
        focusKey(`rename-input-${c.id}`);
        return;
      }
      // Close the form only once the save is accepted, so a failed save keeps the typed name.
      app.store.apply(result).then(() => {
        ui.renameId = null;
        ui.rowError = '';
        app.rerender();
        focusKey(`rename-${c.id}`);
      });
    },
  },
  h('input', {
    type: 'text', class: 'name-input', value: ui.renameValue, autocomplete: 'off',
    'aria-label': `New name for ${c.name}`, 'data-focus-key': `rename-input-${c.id}`,
    'aria-invalid': ui.renameError ? 'true' : null, 'aria-describedby': ui.renameError ? errorId : null,
    onInput: (/** @type {Event} */ e) => { ui.renameValue = valueOf(e); },
    onKeydown: (/** @type {KeyboardEvent} */ e) => { if (e.key === 'Escape') cancel(); },
  }),
  ui.renameError ? h('p', { class: 'error', id: errorId }, ui.renameError) : null,
  h('div', { class: 'row-actions' },
    h('button', { type: 'submit' }, 'Save'),
    h('button', { type: 'button', class: 'secondary', onClick: cancel }, 'Cancel')));
}

/**
 * Confirm a delete. When anything uses the category, ask where it should move to.
 * @param {App} app
 * @param {Category} c
 * @param {Category[]} list in name order, for the move-to choice
 * @returns {HTMLElement}
 */
function deletePanel(app, c, list) {
  const use = categoryUseCount(app.store.state, c.id);
  const used = use.buckets + use.transactions > 0;
  const cancel = () => {
    ui.deleteId = null;
    app.rerender();
    focusKey(`delete-${c.id}`);
  };
  /** @param {string} [targetId] */
  const remove = (targetId) => whileSaving(panel, async () => {
    const result = deleteCategory(app.store.state, c.id, targetId);
    if ('error' in result) {
      ui.deleteError = result.error;
      app.rerender();
      focusKey('delete-target');
      return;
    }
    await app.store.apply(result);
    ui.deleteId = null;
    ui.rowError = '';
    app.rerender();
  });

  const panel = h('section', { class: 'card', 'aria-labelledby': 'delete-heading' },
    h('h3', { id: 'delete-heading', tabindex: '-1', 'data-focus-key': 'delete-heading' }, `Delete ${c.name}`));
  if (!used) {
    panel.append(
      h('p', null, `Nothing uses ${c.name}, so nothing needs to move.`),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'danger', 'data-focus-key': 'delete-confirm', 'data-saves': true, onClick: () => remove() }, 'Yes, delete'),
        h('button', { type: 'button', class: 'secondary', onClick: cancel }, 'Cancel')));
    return panel;
  }
  const parts = [
    use.buckets ? plural(use.buckets, 'bucket', 'buckets') : '',
    use.transactions ? plural(use.transactions, 'transaction', 'transactions') : '',
  ].filter(Boolean);
  const target = h('select', {
    'data-focus-key': 'delete-target',
    onChange: (/** @type {Event} */ e) => { ui.deleteTarget = valueOf(e); },
  },
  h('option', { value: '', selected: ui.deleteTarget === '' }, 'Choose a category'),
  ...list.filter((o) => o.id !== c.id).map((o) => h('option', { value: o.id, selected: o.id === ui.deleteTarget }, o.name)));
  panel.append(
    h('p', null, `${c.name} is used by ${parts.join(' and ')}.`),
    field('Move its items to', target, { error: ui.deleteError }),
    h('div', { class: 'actions' },
      h('button', {
        type: 'button', class: 'danger', 'data-focus-key': 'delete-confirm', 'data-saves': true, onClick: () => remove(ui.deleteTarget || undefined),
      }, 'Delete and move'),
      h('button', { type: 'button', class: 'secondary', onClick: cancel }, 'Cancel')));
  return panel;
}

/**
 * Hide the New category form, with focus back on its button. What was typed is kept.
 * @param {App} app
 */
function closeNew(app) {
  ui.newOpen = false;
  ui.createError = '';
  app.rerender();
  focusKey('new-open');
}

/**
 * @param {App} app
 * @returns {HTMLElement}
 */
function newForm(app) {
  const form = categoryForm(app, {
    draft: ui.draft, error: ui.createError, keyPrefix: 'new', submitLabel: 'Add category', formProps: { class: 'row' },
    buttons: [h('button', { type: 'button', class: 'secondary', onClick: () => closeNew(app) }, 'Cancel')],
    setError: (message) => { ui.createError = message; },
    save: async (changes) => {
      await app.store.apply(changes);
      ui.draft.name = '';
      closeNew(app);
    },
  });
  return h('section', { class: 'card', 'aria-labelledby': 'new-category-heading' },
    h('h3', { id: 'new-category-heading' }, 'New category'),
    form);
}
