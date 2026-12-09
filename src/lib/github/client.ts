import { Octokit } from '@octokit/rest';

export function getOctokit(token: string, fetchImpl?: typeof fetch) {
  return new Octokit({ auth: token, ...(fetchImpl ? { request: { fetch: fetchImpl } } : {}) });
}

export { githubMessage, GitHubNotice } from './notice';

/** Runs the work a few at a time, in order of arrival, so a big project does not hit GitHub with hundreds of requests at once. */
async function inBatches<T, R>(items: T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await work(items[i]); }
  }));
  return out;
}

export interface CommitResult {
  sha: string;
  url: string;
}

// Push all files to a GitHub repo as a single commit
export async function pushFilesToGitHub(opts: {
  token: string;
  owner: string;
  repo: string;
  branch: string;
  files: Record<string, { content: string }>;
  message: string;
  fetch?: typeof fetch;
}): Promise<CommitResult> {
  const octokit = getOctokit(opts.token, opts.fetch);
  const { owner, repo, branch } = opts;

  // Get or create branch ref
  let baseSha: string;
  let baseTreeSha: string;

  try {
    const refData = await octokit.git.getRef({ owner, repo, ref: `heads/${branch}` });
    baseSha = refData.data.object.sha;
    const commitData = await octokit.git.getCommit({ owner, repo, commit_sha: baseSha });
    baseTreeSha = commitData.data.tree.sha;
  } catch (e) {
    // Only "no such branch" (404) or "the repository is empty" (409) mean this is a first push. A refused token, a rate limit or an outage is
    // not an empty repository, and carrying on as if it were would try to write to a repository we cannot reach.
    const status = (e as { status?: number })?.status;
    if (status !== 404 && status !== 409) throw e;
    // Repo is empty (no refs yet). The Git Data API used everywhere else in
    // this function can't bootstrap a truly empty repo — even createBlob
    // 409s with "Git Repository is empty." The Contents API is the one
    // GitHub endpoint documented to work here, so use it just for this one
    // bootstrap file; every push after this one has a real ref/tree and goes
    // through the normal Git Data path above.
    const initCommit = await octokit.repos.createOrUpdateFileContents({
      owner, repo, path: 'README.md',
      message: 'Initial commit',
      content: Buffer.from('# WyberAi Project').toString('base64'),
      branch,
    });
    baseSha = initCommit.data.commit.sha!;
    baseTreeSha = initCommit.data.commit.tree!.sha!;
  }

  // Create blobs for all files
  const treeItems = await inBatches(
    Object.entries(opts.files), 6, async ([path, file]) => {
      const blob = await octokit.git.createBlob({
        owner, repo,
        content: Buffer.from(file.content).toString('base64'),
        encoding: 'base64',
      });
      return { path, mode: '100644' as const, type: 'blob' as const, sha: blob.data.sha };
    },
  );

  // Create tree
  const tree = await octokit.git.createTree({ owner, repo, base_tree: baseTreeSha, tree: treeItems });

  // Create commit
  const commit = await octokit.git.createCommit({
    owner, repo,
    message: opts.message,
    tree: tree.data.sha,
    parents: [baseSha],
  });

  // Update branch ref
  await octokit.git.updateRef({ owner, repo, ref: `heads/${branch}`, sha: commit.data.sha });

  return { sha: commit.data.sha, url: `https://github.com/${owner}/${repo}/commit/${commit.data.sha}` };
}

export async function listUserRepos(token: string) {
  const octokit = getOctokit(token);
  const { data } = await octokit.repos.listForAuthenticatedUser({ sort: 'updated', per_page: 50 });
  return data.map(r => ({ id: r.id, name: r.name, full_name: r.full_name, private: r.private, default_branch: r.default_branch }));
}

export async function createRepo(token: string, name: string, isPrivate = false) {
  const octokit = getOctokit(token);
  // auto_init: true — GitHub's Git Data API (createBlob/createTree/createCommit,
  // used by pushFilesToGitHub below) can't bootstrap a truly empty repo: even
  // the first createBlob call 409s with "Git Repository is empty." A repo
  // created auto_init:false stays in that state until initialized some other
  // way, so every "Connect GitHub" → push flow's first commit failed. Letting
  // GitHub create the initial README commit itself gives the Git Data API a
  // real ref/tree to build the first real push on top of.
  const { data } = await octokit.repos.createForAuthenticatedUser({ name, private: isPrivate, auto_init: true });
  return { full_name: data.full_name, default_branch: data.default_branch ?? 'main' };
}

/** True only when GitHub says so. Anything else, a failed request included, counts as readable by anyone. */
export async function isPrivateRepo(token: string, fullName: string): Promise<boolean> {
  try {
    const [owner, repo] = fullName.split('/');
    const { data } = await getOctokit(token).repos.get({ owner, repo });
    return data.private === true;
  } catch { return false; }
}

/** The repository's details when this token may push to it, otherwise null. */
export async function getPushableRepo(token: string, fullName: string) {
  const [owner, repo, extra] = fullName.split('/');
  if (!owner || !repo || extra !== undefined) return null;
  const { data } = await getOctokit(token).repos.get({ owner, repo });
  return data.permissions?.push ? { full_name: data.full_name, default_branch: data.default_branch ?? 'main' } : null;
}
