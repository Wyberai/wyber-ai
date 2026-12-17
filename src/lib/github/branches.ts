// Choosing which branch a project pushes to and pulls from. Neither action changes the project's files.
//
// What matters is the "last commit" kept with the project: a push is stopped when the branch has moved past it. So a
// switch must leave it at a commit the new branch really contains, or the next push would replace work without a word.

import { getOctokit } from './client'
import { getBranchHead } from './pull'

const MAX_BRANCHES = 100

/** A cautious subset of what git allows. */
export const isBranchName = (name: string): boolean =>
  name.length > 0 && name.length <= 100 && /^[A-Za-z0-9._/-]+$/.test(name)
  && !/^[./-]|[./]$|\.\.|\/\/|\.lock(\/|$)|\/\./.test(name)

/** A reason fit to show the person. */
export class BranchError extends Error {}

export async function listBranches(token: string, owner: string, repo: string): Promise<{ branches: string[]; more: boolean }> {
  const { data } = await getOctokit(token).repos.listBranches({ owner, repo, per_page: MAX_BRANCHES })
  return { branches: data.map(b => b.name), more: data.length === MAX_BRANCHES }
}

interface Target {
  token: string
  owner: string
  repo: string
  branch: string
  /** The commit last pushed or pulled, or null when nothing has been yet. */
  since: string | null
}

/** A new branch starting from the last push or pull, so nothing on it differs from what the project last saw. */
export async function createBranch(opts: Target & { from: string }): Promise<{ lastCommitSha: string | null }> {
  if (!isBranchName(opts.branch)) throw new BranchError('Use letters, numbers, dots, dashes and slashes for the branch name.')
  const sha = opts.since ?? await getBranchHead(opts.token, opts.owner, opts.repo, opts.from)
  try {
    await getOctokit(opts.token).git.createRef({ owner: opts.owner, repo: opts.repo, ref: `refs/heads/${opts.branch}`, sha })
  } catch (err) {
    if ((err as { status?: number }).status === 422) throw new BranchError('A branch with that name may already exist. Choose another name.')
    throw err
  }
  return { lastCommitSha: opts.since }
}

/**
 * Moves to an existing branch. The last commit becomes the newest one the two branches share, so "Get changes" shows
 * what this branch has done since then, and a push is stopped until the person has looked.
 */
export async function switchBranch(opts: Target): Promise<{ lastCommitSha: string }> {
  if (!isBranchName(opts.branch)) throw new BranchError('That branch name cannot be used here.')
  if (!opts.since) throw new BranchError('Push once, or create a new branch, before switching. Otherwise a push could replace that branch’s files without warning.')
  try {
    const { data } = await getOctokit(opts.token).repos.compareCommitsWithBasehead({ owner: opts.owner, repo: opts.repo, basehead: `${opts.since}...${opts.branch}`, per_page: 1 })
    const shared = data.merge_base_commit?.sha
    if (!shared) throw new BranchError('That branch shares no history with your work, so switching to it is not safe.')
    return { lastCommitSha: shared }
  } catch (err) {
    if ((err as { status?: number }).status === 404) throw new BranchError('That branch was not found, or it shares no history with your work.')
    throw err
  }
}
