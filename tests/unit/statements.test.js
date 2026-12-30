import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, applyToState } from '../../src/changes.js';
import { skipCheck, setReminders } from '../../src/accounts.js';
import { undoBatches } from '../../src/import.js';
import { latestCheck, usualEndDay, nextStatementEnd, statementsReady } from '../../src/statements.js';

const TUNING = { statementCheckDay: 7, statementEndDays: 5, statementRecentEnds: 6 };
const acct = (id, kind = 'bank') => ({ id, name: id, currency: 'GBP', kind, repaymentBucketIds: [] });

/** State with one account per entry, and one batch per end date. @param {Record<string, string[]>} ends */
function build(ends, kind = 'bank') {
  const s = emptyState();
  applyToState(s, { put: {
    accounts: Object.keys(ends).map((id) => acct(id, kind)),
    batches: Object.entries(ends).flatMap(([id, list]) => list.map((to, i) => ({
      id: `${id}${i}`, importId: `${id}${i}`, accountId: id, fileName: 'x.csv', fileHash: `${id}${i}`,
      importedAt: '2026-12-15T00:00:00.000Z', rowCount: 1, coversFrom: '2026-01-01', coversTo: to,
    }))),
  } });
  return s;
}
const ready = (s, today) => statementsReady(s, TUNING, today).map((r) => r.account.id);

test('the latest check is the 7th of this month, or of last month before then', () => {
  assert.equal(latestCheck('2027-01-07', 7), '2027-01-07');
  assert.equal(latestCheck('2027-01-06', 7), '2026-12-07');
  assert.equal(latestCheck('2027-01-31', 7), '2027-01-07');
});

// The spec's table: imports end, next end, the last day not listed, the first day listed.
for (const [name, ends, next, before, from] of /** @type {[string, string[], string, string, string][]} */ ([
  ['month ends', ['2026-10-31', '2026-11-30', '2026-12-31'], '2027-01-31', '2027-02-06', '2027-02-07'],
  ['a half month last', ['2026-10-31', '2026-11-30', '2026-12-14'], '2026-12-31', '2027-01-06', '2027-01-07'],
  ['a card near the 5th', ['2026-10-05', '2026-11-04', '2026-12-05'], '2027-01-05', '2027-01-06', '2027-01-07'],
  ['the 10th', ['2026-10-10', '2026-11-10', '2026-12-10'], '2027-01-10', '2027-02-06', '2027-02-07'],
  ['one long file', ['2026-12-20'], '2027-01-20', '2027-02-06', '2027-02-07'],
])) {
  test(`next statement: ${name}`, () => {
    assert.equal(nextStatementEnd(ends, 5), next);
    assert.equal(nextStatementEnd([...ends].reverse(), 5), next, 'in any order');
    assert.deepEqual(ready(build({ A: ends }), before), []);
    assert.deepEqual(ready(build({ A: ends }), from), ['A']);
  });
}

test('usual end day', () => {
  assert.equal(usualEndDay(['2026-10-05', '2026-11-04', '2026-12-05'], 5), 5);
  assert.equal(usualEndDay(['2027-01-31', '2027-02-28', '2027-03-31'], 5), 31);
  assert.equal(usualEndDay(['2026-10-31', '2026-12-01', '2026-12-31'], 5), 31, 'either side of a month end');
  assert.equal(usualEndDay(['2026-12-20'], 5), null, 'one import');
  assert.equal(usualEndDay(['2026-12-29', '2026-12-31'], 5), null, 'two files for one month');
  assert.equal(usualEndDay(['2026-11-30', '2026-12-01'], 5), null, 'two files for one month end');
  assert.equal(usualEndDay(['2026-09-30', '2026-10-31', '2026-11-14', '2026-12-15'], 5), null, 'exactly half');
});

test('an end up to 5 days before the usual day is that statement; 6 days before is not', () => {
  const past = ['2026-08-31', '2026-09-30', '2026-10-31'];
  assert.equal(nextStatementEnd([...past, '2026-11-25'], 5), '2026-12-31');
  assert.equal(nextStatementEnd([...past, '2026-11-24'], 5), '2026-11-30');
});

test('short months', () => {
  assert.equal(nextStatementEnd(['2027-01-31'], 5), '2027-02-28');
  assert.equal(nextStatementEnd(['2026-12-31', '2027-01-31'], 5), '2027-02-28');
  assert.equal(nextStatementEnd(['2028-01-31'], 5), '2028-02-29');
});

test('an older statement imported later does not move "covered to" back', () => {
  const [r] = statementsReady(build({ A: ['2026-11-30', '2026-09-30', '2026-10-31'] }), TUNING, '2027-01-07');
  assert.equal(r.coveredTo, '2026-11-30');
  assert.equal(r.nextEnd, '2026-12-31');
});

test('a skip lasts until the next check, including the days before it', () => {
  const s = build({ A: ['2026-11-30'], B: ['2026-11-30'] });
  applyToState(s, skipCheck(s, 'A', '2027-01'));
  assert.deepEqual(ready(s, '2027-01-07'), ['B']);
  assert.deepEqual(ready(s, '2027-02-06'), ['B']);
  assert.deepEqual(ready(s, '2027-02-07'), ['A', 'B']);
});

test('reminders off, then on', () => {
  const s = build({ A: ['2026-11-30'] });
  applyToState(s, setReminders(s, 'A', false));
  assert.deepEqual(ready(s, '2027-06-07'), []);
  applyToState(s, setReminders(s, 'A', true));
  assert.deepEqual(ready(s, '2027-06-07'), ['A']);
});

test('accounts with no imports and placeholders are never listed', () => {
  assert.deepEqual(ready(build({ A: [] }), '2027-01-07'), []);
  assert.deepEqual(ready(build({ P: ['2026-11-30'] }, 'placeholder'), '2027-01-07'), []);
});

test('undoing the latest import lists the account again', () => {
  const s = build({ A: ['2026-10-31', '2026-11-30', '2026-12-31'] });
  assert.deepEqual(ready(s, '2027-01-07'), []);
  applyToState(s, undoBatches(s, ['A2']));
  assert.deepEqual(ready(s, '2027-01-07'), ['A']);
});

test('a changed statement day settles by the third new statement', () => {
  const ends = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}-05`);
  // The card moves to the 20th. Each check comes after the newest statement was imported.
  for (const [end, check] of [
    ['2026-12-20', '2027-01-07'], ['2027-01-20', '2027-02-07'], ['2027-02-20', '2027-03-07'],
    ['2027-03-20', '2027-04-07'], ['2027-04-20', '2027-05-07'], ['2027-05-20', '2027-06-07'],
  ]) {
    ends.push(end);
    const listed = ready(build({ A: ends }), check);
    // Two new ends can't outvote four old ones, so it settles from the third.
    if (end >= '2027-02-20') assert.deepEqual(listed, [], `imported to ${end}`);
  }
  assert.deepEqual(ready(build({ A: ends }), '2027-07-07'), ['A'], 'and a missing one is still listed');
});
