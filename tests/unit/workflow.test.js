// Pins the parts of the checks workflow that keep an unchecked or stale version from being
// deployed. There's no YAML parser here, so jobs are found by their indentation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const text = fs.readFileSync(new URL('../../.github/workflows/checks.yml', import.meta.url), 'utf8')
  .replace(/^\s*#.*\n/gm, '');
const [top, jobsText] = text.split(/^jobs:\n/m);
/** @type {Record<string, string>} */
const jobs = Object.fromEntries(jobsText.split(/^(?= {2}[\w-]+:$)/m).filter((s) => s.trim())
  .map((s) => [s.slice(0, s.indexOf(':')).trim(), s]));

const REQUIRED = ['banned', 'unit', 'types', 'e2e'];
/** A job's `if`, on one line. @param {string} job */
const condition = (job) => (/^ {4}if: (?:>-\n)?((?:.*\n)(?: {6}.*\n)*)/m.exec(jobs[job])?.[1] ?? '').replace(/\s+/g, ' ').trim();

test('runs once for a pull request, and on main', () => {
  assert.match(top, /^on:\n {2}pull_request:\n {2}push:\n {4}branches: \[main\]\n/m);
});

test('has the four checks the main ruleset requires', () => {
  for (const name of REQUIRED) assert.ok(jobs[name], name);
});

test('the checks are left out only when the same files have already passed', () => {
  for (const name of ['banned', 'unit', 'types', 'browser']) {
    assert.equal(condition(name), "${{ !cancelled() && needs.lookup.outputs.passed != 'true' }}", name);
  }
});

test('e2e fails, and is not skipped, when a browser machine fails or is cancelled', () => {
  assert.equal(condition('e2e'), "${{ always() && needs.lookup.outputs.passed != 'true' }}");
  assert.match(jobs.e2e, /RESULT: \$\{\{ needs\.browser\.result \}\}/);
  assert.match(jobs.e2e, /run: test "\$RESULT" = success\n/);
});

test('every part of the browser suite runs', () => {
  const shards = /shard: \[([\d, ]+)\]/.exec(jobs.browser)?.[1].split(', ').map(Number) ?? [];
  assert.deepEqual(shards, shards.map((_, i) => i + 1));
  assert.ok(jobs.browser.includes(`--shard=\${{ matrix.shard }}/${shards.length}\n`));
});

test('a pass is recorded only after all four checks, on a pull request', () => {
  assert.match(jobs.record, /needs: \[banned, unit, types, e2e\]\n/);
  // Spelled out: the implicit success() is false here, because the skipped lookup is upstream.
  assert.equal(condition('record'), [
    "!cancelled() && github.event_name == 'pull_request' &&",
    "needs.banned.result == 'success' && needs.unit.result == 'success' &&",
    "needs.types.result == 'success' && needs.e2e.result == 'success'",
  ].join(' '));
});

test('deploys from main only, after a known pass or all four checks', () => {
  assert.equal(condition('deploy'), [
    "!cancelled() && github.event_name == 'push' && github.ref == 'refs/heads/main' &&",
    "(needs.lookup.outputs.passed == 'true' ||",
    "(needs.banned.result == 'success' && needs.unit.result == 'success' &&",
    "needs.types.result == 'success' && needs.e2e.result == 'success'))",
  ].join(' '));
});

test('runs on main queue, so an older merge never deploys over a newer one', () => {
  assert.match(top, /^concurrency:\n {2}group: .*\|\| 'checks-main' \}\}\n/m);
  assert.match(top, /cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}\n/);
});

test('only the deploy job can publish, and it never runs npm', () => {
  assert.doesNotMatch(jobs.deploy, /\bnp[mx]\b/);
  assert.match(top, /^permissions:\n {2}contents: read\n(?! )/m);
  for (const [name, job] of Object.entries(jobs)) {
    if (name !== 'deploy') assert.doesNotMatch(job, /: write\b|write-all/, name);
  }
});

test('every action is pinned by commit SHA', () => {
  const uses = [...text.matchAll(/uses: (\S+)/g)].map((m) => m[1]);
  assert.ok(uses.length > 0);
  for (const u of uses) assert.match(u, /^actions\/[\w-]+@[0-9a-f]{40}$/);
});
