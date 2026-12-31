// Backup screen: save a backup file, restore one after checking it, clear categorisation, and
// delete all data. Each of the last three replaces what this app holds in this browser, after
// the user confirms.

/** @import {App} from '../main.js' */
import { h } from '../dom.js';
import { formatLocalDate } from '../dates.js';
import { buildBackup, validateBackup, restoreChanges, backupFileName } from '../backup.js';
import { firstRunChanges, seedDefaults } from '../categories.js';
import { clearDecisions } from '../clear.js';
import { filePicker, help } from './form.js';
import { sectionTabs } from './section-tabs.js';
import { whileSaving, isSaving } from './saving.js';
import { resetImport } from './import.js';

const WARNING = "Backups aren't encrypted, including in Google Drive. The file holds every transaction, with dates, amounts, descriptions and account details.";
const CONFIRM = 'Replace all data in this browser with this backup?';
const CLEAR_CONFIRM = 'Clear all categorisation? Your accounts, categories and transactions stay. Save a backup first if you might want it.';
const DELETE_CONFIRM = 'Delete all data in this browser? Save a backup first if you might want it.';

/** @typedef {'save'|'restore'|'again'} SectionId */

/**
 * The section on show, and the last status and errors with the section they came from.
 * @type {{section: SectionId, from: SectionId, status: string, errors: string[]}}
 */
let view = { section: 'save', from: 'save', status: '', errors: [] };

/** Go back to Save and forget the last status and errors (on entering the screen). */
export function reset() {
  view = { section: 'save', from: 'save', status: '', errors: [] };
}

/** @type {Record<SectionId, (root: HTMLElement, app: App, heading: HTMLElement) => HTMLElement[]>} */
const SECTIONS = { save: saveSection, restore: restoreSection, again: againSection };

/**
 * @param {HTMLElement} root
 * @param {App} app
 * @returns {void}
 */
export function render(root, app) {
  const heading = h('h2', { tabindex: '-1' }, 'Backup');
  const { status, errors } = view.from === view.section ? view : { status: '', errors: [] };
  root.append(
    heading,
    sectionTabs({
      label: 'Backup sections', prefix: 'backup', current: view.section,
      sections: [
        { id: 'save', label: 'Save', dot: app.store.state.settings.unbackedChanges === true, name: 'Save, changes not backed up' },
        { id: 'restore', label: 'Restore' },
        { id: 'again', label: 'Start again' },
      ],
      onPick: (id) => {
        const section = /** @type {SectionId} */ (id);
        view = { section, from: section, status: '', errors: [] };
        app.rerender();
      },
    }),
    h('div', { class: 'narrow' }, ...SECTIONS[view.section](root, app, heading),
      h('p', { role: 'status' }, status),
      errors.length > 0 && h('div', { class: 'banner', role: 'alert' },
        h('p', null, "This backup can't be restored. Nothing was changed."),
        h('ul', null, ...errors.map((e) => h('li', null, e))))),
  );
}

/**
 * @param {HTMLElement} root
 * @param {App} app
 * @param {HTMLElement} heading
 * @returns {HTMLElement[]}
 */
function saveSection(root, app, heading) {
  const { lastBackupAt, unbackedChanges } = app.store.state.settings;
  const last = lastBackupAt ? formatLocalDate(lastBackupAt) : '';
  const when = !last ? 'Not backed up yet.'
    : unbackedChanges ? `You've made changes since your last backup on ${last}.` : `Last backup: ${last}.`;
  return [h('section', { class: 'card' },
    h('h3', null, 'Save a backup'),
    h('p', { id: 'backup-last' }, when),
    h('div', { class: 'actions' },
      h('button', {
        type: 'button', 'data-saves': true, 'data-focus-key': 'backup-save',
        onClick: () => save(app, root, heading),
      }, 'Save backup')),
    help(WARNING))];
}

/**
 * @param {HTMLElement} root
 * @param {App} app
 * @param {HTMLElement} heading
 * @returns {HTMLElement[]}
 */
function restoreSection(root, app, heading) {
  return [h('section', { class: 'card' },
    h('h3', null, 'Restore a backup'),
    h('p', null, 'Replaces everything in this browser with the backup. Older backups are upgraded.'),
    filePicker({
      label: 'Restore from backup', button: 'Choose a backup file…', main: true,
      props: {
        accept: '.json,application/json', 'data-focus-key': 'backup-restore',
        onChange: (/** @type {Event} */ e) => restore(app, root, /** @type {HTMLInputElement} */ (e.target), heading),
      },
    }))];
}

/**
 * @param {HTMLElement} root
 * @param {App} app
 * @param {HTMLElement} heading
 * @returns {HTMLElement[]}
 */
function againSection(root, app, heading) {
  return [
    h('section', { class: 'card' },
      h('h3', null, 'Clear categorisation'),
      h('p', null, 'Removes every decision about your transactions: bucket categories, names and merges, '
        + 'moved and split transactions, transfer decisions, amount rules and card repayments. '
        + 'Keeps your accounts, categories and imported transactions.'),
      h('div', { class: 'actions' },
        h('button', {
          type: 'button', class: 'danger', 'data-saves': true, 'data-focus-key': 'backup-clear',
          onClick: () => clearAll(app, root, heading),
        }, 'Clear…'))),
    h('section', { class: 'card' },
      h('h3', null, 'Delete all data'),
      h('p', null, 'Removes everything from this browser.'),
      h('div', { class: 'actions' },
        h('button', {
          type: 'button', class: 'danger', 'data-saves': true, 'data-focus-key': 'backup-delete',
          onClick: () => deleteAll(app, root, heading),
        }, 'Delete…'))),
  ];
}

/**
 * @param {App} app
 * @param {HTMLElement} root
 * @param {HTMLElement} focusTo
 */
function save(app, root, focusTo) {
  return whileSaving(root, async () => {
    const now = new Date();
    const changesInFile = app.store.userChanges;
    const text = JSON.stringify(buildBackup(app.store.state, now), null, 2);
    const outcome = await writeFile(backupFileName(now), text);
    if (outcome === 'cancelled') return;
    const status = outcome === 'fallback' ? 'Backup saved to your Downloads folder instead.' : 'Backup saved.';
    view = { ...view, from: 'save', status, errors: [] };
    // Other screens still work while the save dialog is open. A change made then isn't in the file.
    // Compared when the write's turn comes, so a change still being saved is counted too.
    await app.store.apply((state) => {
      const unbackedChanges = app.store.userChanges !== changesInFile;
      return { put: { settings: [{ ...state.settings, lastBackupAt: now.toISOString(), unbackedChanges }] } };
    });
  }, focusTo);
}

/**
 * Save through the file picker when there is one. If the user cancels, nothing is saved. Any
 * other picker failure falls back to a download, and so does having no picker.
 * @param {string} name
 * @param {string} text
 * @returns {Promise<'picker'|'download'|'fallback'|'cancelled'>} how the file was saved, if it was
 */
export async function writeFile(name, text) {
  const w = /** @type {any} */ (window);
  if (typeof w.showSaveFilePicker === 'function') {
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: 'Living Costs backup', accept: { 'application/json': ['.json'] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(text);
      await writable.close();
      return 'picker';
    } catch (err) {
      if (/** @type {{name?: unknown}} */ (err ?? {}).name === 'AbortError') return 'cancelled';
      download(name, text);
      return 'fallback';
    }
  }
  download(name, text);
  return 'download';
}

/**
 * Download `text` as a file, through a temporary link to an object URL for our own JSON.
 * @param {string} name
 * @param {string} text
 */
function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = /** @type {HTMLAnchorElement} */ (h('a', { download: name, hidden: true }));
  link.href = url;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

/**
 * Read, check and (after confirmation) restore the chosen file.
 * @param {App} app
 * @param {HTMLElement} root
 * @param {HTMLInputElement} input
 * @param {HTMLElement} focusTo
 */
function restore(app, root, input, focusTo) {
  const file = input.files?.[0];
  // Cleared now, so choosing the same file again fires another change.
  input.value = '';
  if (!file) return Promise.resolve();
  return whileSaving(root, async () => {
    /** @param {string[]} errors */
    const refuse = (errors) => {
      view = { ...view, from: 'restore', status: '', errors };
      app.rerender();
    };
    let text;
    try {
      text = await file.text();
    } catch {
      refuse(['The file could not be read.']);
      return;
    }
    /** @type {unknown} */
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      refuse(["This file isn't valid JSON."]);
      return;
    }
    const result = validateBackup(json);
    if (!result.ok) {
      refuse(result.errors);
      return;
    }
    if (!window.confirm(CONFIRM)) {
      view = { ...view, from: 'restore', status: 'Nothing was restored.', errors: [] };
      app.rerender();
      return;
    }
    await app.store.replaceAll(restoreChanges(result.data, app.store.state.settings));
    // An older backup lacks the newer default categories. Added as on load, so not the user's change.
    // Built when the write's turn comes, so a change saved in between keeps its backup marker.
    await app.store.apply((state) => seedDefaults(app.defaults, state), { userChange: false });
    reset();
    resetImport();
    app.navigate('help');
    showNotice('Backup restored.');
  }, focusTo);
}

/**
 * After confirmation, replace everything with exactly what a first visit stores, then show Help.
 * The confirm comes first (as Undo's does), so declining leaves focus on the button.
 * @param {App} app
 * @param {HTMLElement} root
 * @param {HTMLElement} focusTo
 */
async function deleteAll(app, root, focusTo) {
  if (isSaving() || !window.confirm(DELETE_CONFIRM)) return;
  await whileSaving(root, async () => {
    await app.store.replaceAll(firstRunChanges(app.defaults));
    reset();
    resetImport();
    app.navigate('help');
    showNotice('All data deleted.');
  }, focusTo);
}

/**
 * After confirmation, clear every decision and keep what was loaded, then show Categorise.
 * The confirm comes first, so declining leaves focus on the button.
 * @param {App} app
 * @param {HTMLElement} root
 * @param {HTMLElement} focusTo
 */
async function clearAll(app, root, focusTo) {
  if (isSaving() || !window.confirm(CLEAR_CONFIRM)) return;
  await whileSaving(root, async () => {
    await app.store.replaceAll(clearDecisions(app.store.state));
    reset();
    app.session.skipped.clear();
    app.navigate('categorise');
    showNotice('Categorisation cleared.');
  }, focusTo);
}

/**
 * A short success notice above the screen, with a button to dismiss it. It replaces the last one.
 * @param {string} text
 */
function showNotice(text) {
  const notices = document.getElementById('notices');
  if (!notices) return;
  notices.querySelector('#backup-notice')?.remove();
  const notice = h('div', { class: 'banner', role: 'status', id: 'backup-notice' },
    h('p', null, text),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'secondary', onClick: () => notice.remove() }, 'Dismiss')));
  notices.append(notice);
}
