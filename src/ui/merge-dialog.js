// The merge dialog, used by the Buckets screen and by Looks related on the categorise card. A merge
// can't be undone, so it always goes through here.

/** @import {App} from '../main.js' */
/** @import {Bucket} from '../types.js' */
import { h } from '../dom.js';
import { shownName } from '../bucket-name.js';
import { mergeBuckets } from '../buckets.js';
import { sortedCategories } from '../categories.js';
import { whileSaving } from './saving.js';
import { field, plural, showModalWhenConnected, valueOf } from './form.js';

/**
 * The choices so far. The caller keeps it, so it survives redraws. `nameFrom` is the id of the
 * bucket whose name is kept, and `categoryId` is '' for none.
 * @typedef {{nameFrom: string, categoryId: string}} MergeDraft
 */
/**
 * `survivorId` is the bucket the others move into, by default the one whose name is kept.
 * `onCancel` runs after Escape or Cancel. `onSaving` runs before the save and must forget the draft,
 * so the redraw that follows doesn't show the dialog. `onFailed` must bring it back and redraw.
 * @typedef {{draft: MergeDraft, buckets: Bucket[], survivorId?: string, onCancel: () => void,
 *   onSaving: (survivorId: string) => void, onFailed: () => void}} MergeOptions
 */

/**
 * Append the dialog to `root` and show it: Name to keep (a radio per bucket) and Category (the
 * buckets' categories, in name order, plus None), then Merge or Cancel. Focus starts on Cancel, so
 * Enter doesn't merge by accident.
 * @param {HTMLElement} root
 * @param {App} app
 * @param {MergeOptions} opts
 */
export function appendMergeDialog(root, app, { draft: d, buckets, survivorId, onCancel, onSaving, onFailed }) {
  let merged = false;
  const used = new Set(buckets.map((b) => b.categoryId));
  const offered = sortedCategories(app.store.state).filter((c) => used.has(c.id));
  if (d.categoryId && !offered.some((c) => c.id === d.categoryId)) d.categoryId = '';

  const dialog = /** @type {HTMLDialogElement} */ (h('dialog', {
    'aria-labelledby': 'merge-heading', 'aria-describedby': 'merge-about',
    // Escape and Cancel both end here. A merge sets `merged` first, so this does nothing then. A
    // dialog taken away by a redraw is not a cancel either.
    onClose: () => { if (!merged && dialog.isConnected) onCancel(); },
  }));
  const mergeButton = h('button', { type: 'submit', 'data-saves': true, 'data-focus-key': 'merge-confirm' }, 'Merge');
  const save = () => whileSaving(dialog, async () => {
    const named = buckets.find((b) => b.id === d.nameFrom);
    if (!named) return;
    const survivor = survivorId ?? named.id;
    const others = buckets.map((b) => b.id).filter((id) => id !== survivor);
    const changes = mergeBuckets(app.store.state, survivor, others,
      { displayName: named.displayName, ownName: named.ownName, categoryId: d.categoryId === '' ? undefined : d.categoryId });
    merged = true;
    dialog.close();
    onSaving(survivor);
    try {
      await app.store.apply(changes);
    } catch (err) {
      // Nothing was saved: show the dialog again with the same choices.
      onFailed();
      throw err;
    }
  }, mergeButton);

  dialog.append(
    h('h3', { id: 'merge-heading' }, 'Merge buckets'),
    h('p', { id: 'merge-about' }, `These ${plural(buckets.length, 'bucket', 'buckets')} will become one. You can't undo this. `
      + 'You can split the bucket later, but you may need to recategorise.'),
    h('form', {
      novalidate: true,
      onSubmit: (/** @type {Event} */ e) => { e.preventDefault(); save(); },
    },
    h('fieldset', null, h('legend', null, 'Name to keep'),
      ...buckets.map((b) => h('label', { class: 'choice' },
        h('input', {
          type: 'radio', name: 'merge-name', value: b.id, checked: b.id === d.nameFrom,
          'data-focus-key': `merge-name-${b.id}`,
          onChange: () => { d.nameFrom = b.id; },
        }),
        h('span', { class: 'raw' }, shownName(b, app.tuning))))),
    field('Category', h('select', {
      'data-focus-key': 'merge-category',
      onChange: (/** @type {Event} */ e) => { d.categoryId = valueOf(e); },
    },
    ...offered.map((c) => h('option', { value: c.id, selected: c.id === d.categoryId }, c.name)),
    h('option', { value: '', selected: d.categoryId === '' }, 'None'))),
    h('div', { class: 'actions' },
      mergeButton,
      h('button', { type: 'button', class: 'secondary', autofocus: true, onClick: () => dialog.close() }, 'Cancel'))));
  root.append(dialog);
  showModalWhenConnected(dialog);
}
