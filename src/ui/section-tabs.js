// The strip of buttons under the title of a screen that does several jobs. One section shows at a
// time, and the screen keeps which one.

import { h } from '../dom.js';

/**
 * `count` shows as a highlighted number, and `dot` as the small dot the nav uses. Neither says what
 * it means, so `name` gives the button's whole accessible name while either is on, such as
 * "Suggested, 2 suggestions".
 * @typedef {{id: string, label: string, count?: number, dot?: boolean, name?: string}} Section
 */

/**
 * @param {{label: string, prefix: string, current: string, sections: Section[], onPick: (id: string) => void}} o
 *   label: the group's accessible name. prefix: each button's focus key is `<prefix>-tab-<id>`.
 * @returns {HTMLElement}
 */
export function sectionTabs({ label, prefix, current, sections, onPick }) {
  return h('div', { class: 'section-tabs', role: 'group', 'aria-label': label },
    ...sections.map(({ id, label: text, count = 0, dot = false, name }) => h('button', {
      type: 'button', class: dot ? 'dot' : null, 'aria-pressed': String(id === current),
      'aria-label': count > 0 || dot ? name : null, 'data-focus-key': `${prefix}-tab-${id}`,
      onClick: () => onPick(id),
    }, text, count > 0 && ' ', count > 0 && h('span', { class: 'count' }, count))));
}
