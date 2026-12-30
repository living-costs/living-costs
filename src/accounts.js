// Changing an account's kind and its statement reminders.

/** @import {State, Changes} from './types.js' */

/**
 * Set a bank, card or savings account's kind. Nothing changes for a placeholder, an unknown
 * account, or a kind it already has.
 * @param {State} state
 * @param {string} accountId
 * @param {'bank'|'card'|'savings'} kind
 * @returns {Changes}
 */
export function setAccountKind(state, accountId, kind) {
  const account = state.accounts.find((a) => a.id === accountId);
  if (!account || account.kind === 'placeholder' || account.kind === kind) return {};
  return { put: { accounts: [{ ...account, kind }] } };
}

/**
 * The account, unless it is unknown or a placeholder, which never has reminders.
 * @param {State} state
 * @param {string} accountId
 */
const withReminders = (state, accountId) => state.accounts.find((a) => a.id === accountId && a.kind !== 'placeholder');

/**
 * Leave an account out of one monthly statement check. The next check includes it again.
 * @param {State} state
 * @param {string} accountId
 * @param {string} month the check's month, YYYY-MM
 * @returns {Changes}
 */
export function skipCheck(state, accountId, month) {
  const account = withReminders(state, accountId);
  if (!account || account.skippedCheck === month) return {};
  return { put: { accounts: [{ ...account, skippedCheck: month }] } };
}

/**
 * Turn an account's statement reminders on or off.
 * @param {State} state
 * @param {string} accountId
 * @param {boolean} on
 * @returns {Changes}
 */
export function setReminders(state, accountId, on) {
  const account = withReminders(state, accountId);
  if (!account || on === !account.remindersOff) return {};
  const { remindersOff: _, ...rest } = account;
  return { put: { accounts: [on ? rest : { ...rest, remindersOff: true }] } };
}
