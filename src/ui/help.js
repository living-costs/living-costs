// Help screen. The text is static in index.html (#help-content); this shows a copy of it.

/** @import {App} from '../main.js' */
import { h } from '../dom.js';

/**
 * @param {HTMLElement} root
 * @param {App} app
 * @returns {void}
 */
export function render(root, app) {
  const source = document.getElementById('help-content');
  /** @type {HTMLElement | null} */
  let content = null;
  if (source) {
    content = /** @type {HTMLElement} */ (source.cloneNode(true));
    content.removeAttribute('id');
    content.hidden = false;
    // Not in index.html: the class's grid would show the hidden original too.
    content.classList.add('help-page');
    // The hidden original keeps its ids, so the copy's must differ.
    for (const el of content.querySelectorAll('[id]')) el.id = `${el.id}-shown`;
    for (const el of content.querySelectorAll('[aria-labelledby]')) {
      el.setAttribute('aria-labelledby', `${el.getAttribute('aria-labelledby')}-shown`);
    }
  }
  const { settings } = app.store.state;
  const gotIt = settings.helpDismissed ? null : h('button', {
    type: 'button',
    'data-focus-key': 'help-got-it',
    onClick: () => app.store.apply((state) => ({ put: { settings: [{ ...state.settings, helpDismissed: true }] } })),
  }, 'Got it');
  const actions = h('div', { class: 'actions' },
    gotIt,
    h('button', {
      type: 'button', class: gotIt ? 'secondary' : null, 'data-focus-key': 'help-import',
      onClick: () => app.navigate('accounts'),
    }, 'Import a statement'));
  root.append(
    h('h2', { tabindex: '-1', class: 'visually-hidden' }, 'Help'),
    content ?? h('p', null, 'Help text is missing.'));
  (content?.querySelector('.card') ?? root).append(actions);
}
