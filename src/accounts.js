// The order accounts are listed in, and changing an account's kind and its statement reminders.

/** @import {Account, State, Changes} from './types.js' */
import { cmp, compareNames } from './order.js';

/** @type {Record<Account['kind'], number>} */
const KIND_ORDER = { bank: 0, card: 1, savings: 2, placeholder: 3 };

/**
 * The order accounts are listed in everywhere: by kind, with cards that aren't imported last, then
 * by name. Ties (names equal ignoring case and accents) fall back to id, so the order is fixed.
 * @param {Account} a
 * @param {Account} b
 * @returns {number}
 */
export const compareAccounts = (a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]
  || compareNames(a.name, b.name) || cmp(a.id, b.id);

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
