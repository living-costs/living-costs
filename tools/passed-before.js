// Run by the checks workflow on main: have these exact files already passed every check, on a pull
// request in this repository? Any doubt or failure means no, so the checks run.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const API = 'https://api.github.com';
const WORKFLOW = '.github/workflows/checks.yml';
const TIMEOUT_MS = 10_000;

/** The artifact a pull request's run uploads once every check has passed. @param {string} tree */
export const artifactName = (tree) => `checks-passed-${tree}`;

/**
 * Whether a pull request run of the checks workflow, from this repository and not a fork, passed on
 * this git tree. Never throws.
 * @param {{repo: string, repoId: number, tree: string, token: string, request?: typeof fetch}} options
 * @returns {Promise<boolean>}
 */
export async function passedBefore({ repo, repoId, tree, token, request = fetch }) {
  if (!/^[0-9a-f]{40}$/.test(tree)) return false;
  const get = async (/** @type {string} */ path) => {
    const response = await request(`${API}/repos/${repo}/actions/${path}`, {
      headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path}`);
    return response.json();
  };
  try {
    const name = artifactName(tree);
    const { artifacts } = await get(`artifacts?name=${name}&per_page=100`);
    for (const artifact of artifacts) {
      const from = artifact.workflow_run;
      if (artifact.name !== name || artifact.expired !== false) continue;
      if (from?.repository_id !== repoId || from.head_repository_id !== repoId) continue;
      const run = await get(`runs/${from.id}`);
      if (run.path === WORKFLOW && run.event === 'pull_request' && run.conclusion === 'success') return true;
    }
  } catch (err) {
    console.error(`Lookup failed: ${err instanceof Error ? err.message : err}`);
  }
  return false;
}

if (process.argv[1] && fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(process.argv[1])) {
  const { GITHUB_REPOSITORY = '', GITHUB_REPOSITORY_ID, GH_TOKEN = '', GITHUB_OUTPUT } = process.env;
  const tree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { encoding: 'utf8' }).trim();
  const passed = await passedBefore({ repo: GITHUB_REPOSITORY, repoId: Number(GITHUB_REPOSITORY_ID), tree, token: GH_TOKEN });
  console.log(passed ? `Tree ${tree} already passed on a pull request.` : `No pass found for tree ${tree}: running every check.`);
  if (GITHUB_OUTPUT) fs.appendFileSync(GITHUB_OUTPUT, `passed=${passed}\n`);
}
