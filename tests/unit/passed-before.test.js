import { test } from 'node:test';
import assert from 'node:assert/strict';
import { artifactName, passedBefore } from '../../tools/passed-before.js';

const TREE = 'a1'.repeat(20);
const REPO_ID = 42;
const RUN = { id: 7, path: '.github/workflows/checks.yml', event: 'pull_request', conclusion: 'success' };
const ARTIFACT = {
  name: `checks-passed-${TREE}`, expired: false,
  workflow_run: { id: 7, repository_id: REPO_ID, head_repository_id: REPO_ID },
};

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

/** A stand-in for GitHub's API that holds these artifacts and runs. Records each call. */
function github({ artifacts = [ARTIFACT], runs = [RUN] } = {}) {
  const calls = [];
  const request = async (url, options) => {
    calls.push({ url: String(url), options });
    const { pathname, searchParams } = new URL(url);
    if (pathname === '/repos/o/r/actions/artifacts') {
      assert.equal(searchParams.get('name'), artifactName(TREE));
      return json({ total_count: artifacts.length, artifacts });
    }
    const run = runs.find((r) => pathname === `/repos/o/r/actions/runs/${r.id}`);
    return run ? json(run) : json({ message: 'Not Found' }, 404);
  };
  return { calls, request };
}
const ask = (request, tree = TREE) => passedBefore({ repo: 'o/r', repoId: REPO_ID, tree, token: 't', request });

test('a pull request run in this repository that passed on the same tree counts', async () => {
  const { calls, request } = github();
  assert.equal(await ask(request), true);
  assert.equal(calls.length, 2);
  for (const { options } of calls) {
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(options.headers.authorization, 'Bearer t');
  }
});

const workflowRun = (extra) => [{ ...ARTIFACT, workflow_run: { ...ARTIFACT.workflow_run, ...extra } }];
for (const [name, held] of Object.entries({
  'no artifacts': { artifacts: [] },
  'an expired artifact': { artifacts: [{ ...ARTIFACT, expired: true }] },
  'an artifact with another name': { artifacts: [{ ...ARTIFACT, name: `checks-passed-${'b'.repeat(40)}` }] },
  'an artifact with no run': { artifacts: [{ ...ARTIFACT, workflow_run: null }] },
  'a run from a fork': { artifacts: workflowRun({ head_repository_id: 99 }) },
  'a run in another repository': { artifacts: workflowRun({ repository_id: 99 }) },
  'another workflow': { runs: [{ ...RUN, path: '.github/workflows/other.yml' }] },
  'a push run': { runs: [{ ...RUN, event: 'push' }] },
  'a failed run': { runs: [{ ...RUN, conclusion: 'failure' }] },
  'an unfinished run': { runs: [{ ...RUN, conclusion: null }] },
  'a run that is gone': { runs: [] },
})) {
  test(`${name} does not count`, async () => {
    assert.equal(await ask(github(held).request), false);
  });
}

test('a good artifact after a bad one counts', async () => {
  const fork = workflowRun({ head_repository_id: 99 })[0];
  assert.equal(await ask(github({ artifacts: [fork, ARTIFACT] }).request), true);
});

for (const [name, request] of Object.entries({
  'a 403': async () => json({ artifacts: [ARTIFACT] }, 403),
  'a 500': async () => json({}, 500),
  'a failed request': async () => { throw new TypeError('fetch failed'); },
  'a body that is not JSON': async () => new Response('<html>'),
  'a body with no list': async () => json({}),
  'a null body': async () => json(null),
})) {
  test(`${name} means not passed, without throwing`, async () => {
    assert.equal(await ask(request), false);
  });
}

test('something that is not a tree hash is refused without a request', async () => {
  for (const tree of ['', 'main', 'A1'.repeat(20), `${TREE}0`, `${TREE}\n`]) {
    const { calls, request } = github();
    assert.equal(await ask(request, tree), false);
    assert.equal(calls.length, 0);
  }
});
