// Whether this browser holds changes that aren't in a backup: the settings row's `unbackedChanges`.

/** @import {State, Changes, Settings} from './types.js' */

/**
 * Whether the changes touch anything besides settings, which hold nothing the user would lose.
 * @param {Changes} changes
 * @returns {boolean}
 */
export function touchesData(changes) {
  return [changes.put, changes.del].some((byStore) => Object.entries(byStore ?? {})
    .some(([name, list]) => name !== 'settings' && (list?.length ?? 0) > 0));
}

/**
 * The same changes, also marking the settings row as holding changes that aren't backed up.
 * Returned as given when they touch only settings, or when the row is marked already.
 * @param {State} state
 * @param {Changes} changes
 * @returns {Changes}
 */
export function markUnbacked(state, changes) {
  if (!touchesData(changes)) return changes;
  const row = /** @type {Settings} */ (changes.put?.settings?.[0] ?? state.settings);
  if (row.unbackedChanges) return changes;
  return { ...changes, put: { ...changes.put, settings: [{ ...row, unbackedChanges: true }] } };
}
