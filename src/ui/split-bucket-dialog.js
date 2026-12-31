// The Split bucket dialog, on an opened bucket that holds more than one description.

/** @import {App} from '../main.js' */
/** @import {Bucket} from '../types.js' */
import { h } from '../dom.js';
import { shownName } from '../bucket-name.js';
import { bucketDescriptions, splitBucket } from '../buckets.js';
import { whileSaving } from './saving.js';
import { focusKey, plural, showModalWhenConnected } from './form.js';

/**
 * The descriptions ticked so far. The caller keeps it, so it survives redraws.
 * @typedef {{keys: Set<string>, error: string}} SplitDraft
 */
/**
 * `onCancel` runs after Escape or Cancel. `onSaving` runs before the save and must forget the draft,
 * so the redraw that follows doesn't show the dialog. `onFailed` must bring it back and redraw.
 * @typedef {{draft: SplitDraft, bucket: Bucket, onCancel: () => void, onSaving: () => void,
 *   onSaved: (newBucketId: string) => void, onFailed: () => void}} SplitOptions
 */

/** @param {string} key */
const boxKey = (key) => `split-description-${key}`;

/**
 * Append the dialog to `root` and show it: a checkbox for each description, then Split or Cancel.
 * @param {HTMLElement} root
 * @param {App} app
 * @param {SplitOptions} opts
 */
export function appendSplitBucketDialog(root, app, { draft: d, bucket, onCancel, onSaving, onSaved, onFailed }) {
  let saved = false;
  const descriptions = bucketDescriptions(app.store.state, bucket.id);
  const names = descriptions.map(({ key, exampleRawTexts }) => shownName({ displayName: key, keys: [key], exampleRawTexts }, app.tuning));
  const category = app.store.state.categories.find((c) => c.id === bucket.categoryId);

  const dialog = /** @type {HTMLDialogElement} */ (h('dialog', {
    'aria-labelledby': 'split-bucket-heading', 'aria-describedby': 'split-bucket-about',
    // Escape and Cancel both end here. A split sets `saved` first, so this does nothing then.
    onClose: () => { if (!saved && dialog.isConnected) onCancel(); },
  }));
  const error = h('p', { class: 'error', id: 'split-bucket-error' }, d.error);
  const group = h('fieldset', null, h('legend', null, 'Descriptions in this bucket'),
    ...descriptions.map(({ key, count }, i) => h('label', { class: 'choice' },
      h('input', {
        type: 'checkbox', checked: d.keys.has(key), 'data-focus-key': boxKey(key),
        onChange: (/** @type {Event} */ e) => {
          if (/** @type {HTMLInputElement} */ (e.target).checked) d.keys.add(key);
          else d.keys.delete(key);
        },
      }),
      // Two that are shown the same are told apart by their full text.
      h('span', null, h('span', { class: 'raw' }, names.filter((n) => n === names[i]).length > 1 ? key : names[i]),
        ' ', h('span', { class: 'muted' }, plural(count, 'transaction', 'transactions'))))));
  /** @param {string} message */
  const setError = (message) => {
    d.error = message;
    error.textContent = message;
    error.hidden = !message;
    if (message) group.setAttribute('aria-describedby', error.id);
    else group.removeAttribute('aria-describedby');
  };
  setError(d.error);

  const splitButton = h('button', { type: 'submit', 'data-saves': true, 'data-focus-key': 'split-bucket-confirm' }, 'Split');
  const save = () => whileSaving(dialog, async () => {
    if (d.keys.size === 0 || d.keys.size === descriptions.length) {
      setError('Choose at least one, and leave at least one.');
      focusKey(boxKey(descriptions[0].key));
      return;
    }
    setError('');
    const { changes, newBucketId } = splitBucket(app.store.state, bucket.id, [...d.keys]);
    saved = true;
    dialog.close();
    onSaving();
    try {
      await app.store.apply(changes);
    } catch (err) {
      // Nothing was saved: show the dialog again with the same ticks.
      onFailed();
      throw err;
    }
    onSaved(newBucketId);
  }, splitButton);

  dialog.append(
    h('h3', { id: 'split-bucket-heading' }, 'Split bucket'),
    h('p', { id: 'split-bucket-about' }, 'Choose what to move to a new bucket.'),
    h('form', {
      novalidate: true,
      onSubmit: (/** @type {Event} */ e) => { e.preventDefault(); save(); },
    },
    group,
    error,
    category ? h('p', null, `Both buckets stay in ${category.name}. Change either on the Buckets screen.`) : '',
    h('div', { class: 'actions' },
      splitButton,
      h('button', { type: 'button', class: 'secondary', onClick: () => dialog.close() }, 'Cancel'))));
  root.append(dialog);
  showModalWhenConnected(dialog);
}
