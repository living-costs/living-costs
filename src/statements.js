// Which accounts have a statement ready to import. CSV files carry no statement date, so each
// account's next statement end is worked out from the dates its imports cover up to. A monthly
// check, on a fixed day, keeps the reminder to about one session a month.
/** @import {State, Account} from './types.js' */
import { addDays, daysBetween, monthOf, monthStart, monthEnd } from './dates.js';
import { cmp } from './order.js';

/** A usual end day of 31 means the last day of the month. */
const MONTH_END = 31;
/** A usual end day from this one on is read as the last day of the month. */
const MONTH_END_FROM = 28;

/** @typedef {{account: Account, coveredTo: string, nextEnd: string}} ReadyStatement */

/** @param {string} month YYYY-MM @param {number} day @returns {string} that day, or the month's last if it is shorter */
function dayIn(month, day) {
  const end = monthEnd(month);
  return day >= Number(end.slice(8)) ? end : `${month}-${String(day).padStart(2, '0')}`;
}

/** @param {string} month @returns {string} the month before */
const prevMonth = (month) => monthOf(addDays(monthStart(month), -1));
/** @param {string} month @returns {string} the month after */
const nextMonth = (month) => monthOf(addDays(monthEnd(month), 1));
/** @param {string} iso @returns {number} */
const dayOf = (iso) => Number(iso.slice(8));

/**
 * The latest monthly check on or before `today`. Its month is what a skip stores.
 * @param {string} today YYYY-MM-DD
 * @param {number} checkDay
 * @returns {string}
 */
export function latestCheck(today, checkDay) {
  const month = monthOf(today);
  const check = dayIn(month, checkDay);
  return check <= today ? check : dayIn(prevMonth(month), checkDay);
}

/**
 * The occurrence of `day` nearest to `end`, and how many days apart they are.
 * @param {string} end
 * @param {number} day
 */
function nearest(end, day) {
  const month = monthOf(end);
  return [prevMonth(month), month, nextMonth(month)]
    .map((m) => ({ date: dayIn(m, day), days: Math.abs(daysBetween(end, dayIn(m, day))) }))
    .reduce((a, b) => (b.days < a.days ? b : a));
}

/**
 * The day of the month most of `ends` fall near: at most `allowance` days either side, counting
 * across month ends. Needs more than half of them, in at least two different months, so a half
 * month or a re-export is ignored.
 * @param {string[]} ends YYYY-MM-DD, in any order
 * @param {number} allowance
 * @returns {number|null} 1 to 27, 31 for the last day of the month, or null for no pattern
 */
export function usualEndDay(ends, allowance) {
  const days = new Set(ends.map((e) => (dayOf(e) >= MONTH_END_FROM ? MONTH_END : dayOf(e))));
  const found = [...days].map((day) => {
    const near = ends.map((e) => nearest(e, day)).filter((n) => n.days <= allowance);
    return {
      day, count: near.length,
      months: new Set(near.map((n) => n.date)).size,
      distance: near.reduce((sum, n) => sum + n.days, 0),
    };
  })
    .filter((c) => c.months >= 2 && c.count * 2 > ends.length)
    .sort((a, b) => b.count - a.count || a.distance - b.distance || b.day - a.day);
  return found.length > 0 ? found[0].day : null;
}

/**
 * When the statement after the latest one should end. A latest end up to `allowance` days before
 * the usual day is that statement, as a file's last transaction can fall a little early. With no
 * usual day, it is a month after the latest end.
 * @param {string[]} ends YYYY-MM-DD, in any order, at least one
 * @param {number} allowance
 * @returns {string}
 */
export function nextStatementEnd(ends, allowance) {
  const latest = [...ends].sort(cmp)[ends.length - 1];
  const day = usualEndDay(ends, allowance);
  let month = monthOf(latest);
  if (day === null) return dayIn(nextMonth(month), dayOf(latest));
  while (daysBetween(latest, dayIn(month, day)) <= allowance) month = nextMonth(month);
  return dayIn(month, day);
}

/**
 * Accounts whose next statement should have ended by the latest monthly check. Leaves out
 * placeholders, accounts with no imports, ones skipped for this check and ones with reminders off.
 * Only each account's latest `statementRecentEnds` ends count, so a changed statement day soon
 * settles instead of being outvoted by old imports.
 * @param {State} state
 * @param {{statementCheckDay: number, statementEndDays: number, statementRecentEnds: number}} tuning
 * @param {string} today YYYY-MM-DD, the local date
 * @returns {ReadyStatement[]} in account order
 */
export function statementsReady(state, tuning, today) {
  const check = latestCheck(today, tuning.statementCheckDay);
  /** @type {ReadyStatement[]} */
  const out = [];
  for (const account of state.accounts) {
    if (account.kind === 'placeholder' || account.remindersOff || account.skippedCheck === monthOf(check)) continue;
    const ends = state.batches.filter((b) => b.accountId === account.id).map((b) => b.coversTo)
      .sort(cmp).slice(-tuning.statementRecentEnds);
    if (ends.length === 0) continue;
    const nextEnd = nextStatementEnd(ends, tuning.statementEndDays);
    if (nextEnd <= check) out.push({ account, coveredTo: ends[ends.length - 1], nextEnd });
  }
  return out;
}
