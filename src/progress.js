// Categorising progress and the categorise card's queue. Both use the counted transactions:
// those in months their account fully covers in the analysis window (decision D1).
//
// Currency caveat: the absolute totals here add minor units across currencies. They are used
// only to order buckets and, by the UI, as money when every counted transaction shares one
// currency (see soleCurrency in money.js). Never show them as money otherwise.

/** @import {State, Transaction, Bucket} from './types.js' */
/** @import {ResolveContext} from './resolve.js' */
/** @import {MonthCell} from './typical.js' */
import { analysisWindow } from './coverage.js';
import { monthCells } from './typical.js';
import { mainDirection } from './month-bars.js';
import { buildContext, resolve } from './resolve.js';
import { monthOf } from './dates.js';
import { divRound, soleCurrency } from './money.js';
import { cmp, compareNames } from './order.js';

/** @typedef {{windowMonths:number, coverageGapDays:number}} ProgressTuning */
/** @typedef {{absTotal:number, txns:Transaction[]}} BucketCount */

/**
 * Transactions whose month is in the window for their account.
 * @param {State} state
 * @param {ProgressTuning} tuning
 * @returns {Transaction[]}
 */
export function countedTransactions(state, tuning) {
  const { accountMonths } = analysisWindow(state, tuning);
  return state.transactions.filter((t) => accountMonths.get(t.accountId)?.has(monthOf(t.date)) ?? false);
}

/**
 * Counted transactions that are not confirmed transfers.
 * @param {State} state
 * @param {ProgressTuning} tuning
 * @param {ResolveContext} ctx
 * @returns {Transaction[]}
 */
const countedSpending = (state, tuning, ctx) => countedTransactions(state, tuning).filter((t) => !ctx.paired.has(t.fingerprint));

/**
 * Per bucket: the counted transactions (not confirmed transfers) and their absolute total.
 * Buckets with nothing counted are absent. `absTotal` sums across currencies (see the caveat at
 * the top): it is for ordering, and for display only when the bucket has a single currency.
 * @param {State} state
 * @param {ProgressTuning} tuning
 * @returns {Map<string, BucketCount>}
 */
export function bucketCounts(state, tuning) {
  const ctx = buildContext(state);
  /** @type {Map<string, BucketCount>} */
  const out = new Map();
  for (const t of countedSpending(state, tuning, ctx)) {
    const entry = out.get(t.bucketId) ?? { absTotal: 0, txns: [] };
    entry.absTotal += Math.abs(t.amountMinor);
    entry.txns.push(t);
    out.set(t.bucketId, entry);
  }
  return out;
}

/**
 * Value categorised so far, by absolute amount, and how many buckets are still waiting.
 * A part with a category of any kind (including transfer and ignore) counts as categorised.
 * Both totals sum across currencies (see the caveat at the top), so they are shown as money only
 * when the counted transactions share one currency.
 * @param {State} state
 * @param {ProgressTuning} tuning
 * @returns {{categorisedAbs:number, totalAbs:number, bucketsLeft:number}}
 */
export function progress(state, tuning) {
  const ctx = buildContext(state);
  const { categorisedAbs, totalAbs } = valueTotals(countedSpending(state, tuning, ctx), ctx);
  return { categorisedAbs, totalAbs, bucketsLeft: cardQueue(state, tuning, new Set()).length };
}

/**
 * Absolute value of some transactions' parts, and of the parts with a category.
 * @param {Transaction[]} txns
 * @param {ResolveContext} ctx
 * @returns {{categorisedAbs:number, totalAbs:number}}
 */
function valueTotals(txns, ctx) {
  let categorisedAbs = 0;
  let totalAbs = 0;
  for (const t of txns) {
    for (const part of resolve(t, ctx).parts) {
      const abs = Math.abs(part.amountMinor);
      totalAbs += abs;
      if (part.categoryId) categorisedAbs += abs;
    }
  }
  return { categorisedAbs, totalAbs };
}

/**
 * Whole percent categorised by value, rounded down so 100 means everything is categorised.
 * @param {number} categorisedAbs
 * @param {number} totalAbs more than zero
 * @returns {number}
 */
export const percentDone = (categorisedAbs, totalAbs) => Math.floor((categorisedAbs * 100) / totalAbs);

/**
 * The percent categorised by value, or null when it would mislead: nothing is counted, or the
 * counted transactions are in more than one currency (see the caveat at the top).
 * @param {State} state
 * @param {ProgressTuning} tuning
 * @returns {number|null}
 */
export function categorisedPercent(state, tuning) {
  const ctx = buildContext(state);
  const txns = countedSpending(state, tuning, ctx);
  if (!soleCurrency(txns)) return null;
  const { categorisedAbs, totalAbs } = valueTotals(txns, ctx);
  return totalAbs > 0 ? percentDone(categorisedAbs, totalAbs) : null;
}

/**
 * Buckets for the card, largest absolute counted total first: uncategorised buckets with
 * something counted, plus any bucket with a flagged row waiting for a decision. Skipped
 * buckets are left out. Equal totals fall back to name order. The ordering totals sum across
 * currencies (see the caveat at the top).
 * @param {State} state
 * @param {ProgressTuning} tuning
 * @param {Set<string>} skipped bucket ids
 * @returns {Bucket[]}
 */
export function cardQueue(state, tuning, skipped) {
  const ctx = buildContext(state);
  const counts = bucketCounts(state, tuning);
  const flagged = new Set(state.transactions.filter((t) => t.flaggedRuleId).map((t) => t.bucketId));
  const total = (/** @type {Bucket} */ b) => counts.get(b.id)?.absTotal ?? 0;
  return state.buckets
    .filter((b) => {
      if (skipped.has(b.id)) return false;
      if (flagged.has(b.id)) return true;
      const categorised = b.categoryId !== undefined && ctx.categories.has(b.categoryId);
      return !categorised && total(b) > 0;
    })
    .sort((a, b) => total(b) - total(a) || compareNames(a.displayName, b.displayName) || cmp(a.id, b.id));
}

/**
 * About how much a bucket comes to a month, by D1: each account's absolute counted total divided
 * by the number of months that account counts, rounded with divRound, then summed. An account
 * counting no months contributes nothing. `months` is the month count when every contributing
 * account has the same one, otherwise null. Sums across currencies, like `absTotal`.
 * @param {BucketCount} count
 * @param {Map<string, Set<string>>} accountMonths from analysisWindow
 * @returns {{perMonth:number, months:number|null}}
 */
export function monthlyFigure(count, accountMonths) {
  /** @type {Map<string, number>} */
  const byAccount = new Map();
  for (const t of count.txns) byAccount.set(t.accountId, (byAccount.get(t.accountId) ?? 0) + Math.abs(t.amountMinor));
  let perMonth = 0;
  const counts = new Set();
  for (const [accountId, total] of byAccount) {
    const n = accountMonths.get(accountId)?.size ?? 0;
    counts.add(n);
    if (n > 0) perMonth += divRound(total, n);
  }
  return { perMonth, months: counts.size === 1 ? [...counts][0] : null };
}

/**
 * Whether a transaction has been moved off its bucket by an override or a split. An override to
 * a category that no longer exists resolves to none, so it does not count as moved.
 * @param {Transaction} t
 * @param {ResolveContext} ctx
 * @returns {boolean}
 */
const moved = (t, ctx) => {
  const { source } = resolve(t, ctx);
  return source === 'override' || source === 'split';
};

/**
 * The categorise card's figures for one bucket. `kept`: the counted transactions not moved to
 * another category, with their absolute total, or undefined when every one is moved. `accounts`:
 * one series per account with counted transactions in the bucket (moved ones included, so the
 * account's cells stay while a move can still be undone), in account order. Each cell is a
 * window month: the absolute total of the kept transactions, or null when the account doesn't
 * fully cover it. `against` marks a month whose money went the other way from most of the
 * account's, such as a refund, since an absolute total can't show it. High and low are
 * worked out as on the category view, over covered months only, and a marked month that went the
 * other way is low.
 * @param {State} state
 * @param {ProgressTuning & {unusualMonthPercent:number}} tuning
 * @param {BucketCount} count from bucketCounts
 * @returns {{months:string[], accountMonths:Map<string,Set<string>>, kept:BucketCount|undefined,
 *   accounts:{accountId:string, cells:(MonthCell & {against?: 'in'|'out'})[]}[]}}
 */
export function bucketMonths(state, tuning, count) {
  const { months, accountMonths } = analysisWindow(state, tuning);
  const ctx = buildContext(state);
  const txns = count.txns.filter((t) => !moved(t, ctx));
  const kept = txns.length > 0 ? { absTotal: txns.reduce((a, t) => a + Math.abs(t.amountMinor), 0), txns } : undefined;
  const inBucket = new Set(count.txns.map((t) => t.accountId));
  const accounts = state.accounts.filter((a) => inBucket.has(a.id)).map((a) => {
    /** @type {Map<string, number>} */
    const sums = new Map();
    /** @type {Map<string, number>} */
    const signed = new Map();
    for (const t of txns) {
      if (t.accountId !== a.id) continue;
      const m = monthOf(t.date);
      sums.set(m, (sums.get(m) ?? 0) + Math.abs(t.amountMinor));
      signed.set(m, (signed.get(m) ?? 0) + t.amountMinor);
    }
    const covered = accountMonths.get(a.id) ?? new Set();
    const main = mainDirection(months.filter((m) => covered.has(m)).map((m) => signed.get(m) ?? 0));
    const cells = monthCells(months, covered, sums, tuning.unusualMonthPercent).map((c) => {
      const net = signed.get(c.month) ?? 0;
      if (c.total === null || net * main >= 0) return c;
      return { ...c, unusual: c.unusual && /** @type {const} */ ('low'), against: /** @type {'in'|'out'} */ (net > 0 ? 'in' : 'out') };
    });
    return { accountId: a.id, cells };
  });
  return { months, accountMonths, kept, accounts };
}
