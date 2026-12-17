// "Push to preview" and "Promote to live" on the person's own GitHub repository. The preview is one pull request on one
// branch, so a host connected to the repository (Vercel, Netlify) builds a preview of it, and promoting merges it into
// the main branch, which that host puts live. Nothing is force-pushed to the main branch.

import { getOctokit, pushFilesToGitHub } from './client'
import { getBranchHead } from './pull'

export const PREVIEW_BRANCH = 'wyber-preview'

export class ShipError extends Error {}

export interface Preview {
  number: number
  /** The pull request on GitHub. */
  url: string
  sha: string
  /** The running preview, once the host connected to the repository has built it. */
  siteUrl?: string
}

type Where = { token: string; owner: string; repo: string; base: string }

export async function openPreview({ token, owner, repo, base }: Where): Promise<Preview | null> {
  const { data } = await getOctokit(token).pulls.list({ owner, repo, head: `${owner}:${PREVIEW_BRANCH}`, base, state: 'open' })
  return data[0] ? { number: data[0].number, url: data[0].html_url, sha: data[0].head.sha } : null
}

/** The address the connected host gave this commit, if it has built it. No host connected is not an error. */
export async function previewSite({ token, owner, repo }: Where, sha: string): Promise<string | undefined> {
  try {
    const octokit = getOctokit(token)
    const { data: deployments } = await octokit.repos.listDeployments({ owner, repo, sha, per_page: 3 })
    for (const d of deployments) {
      const { data: states } = await octokit.repos.listDeploymentStatuses({ owner, repo, deployment_id: d.id, per_page: 5 })
      const ready = states.find(s => s.state === 'success' && /^https:\/\//.test(s.environment_url ?? ''))
      if (ready) return ready.environment_url
    }
  } catch { /* the preview itself still stands */ }
  return undefined
}

export async function sendToPreview(opts: Where & { since: string; files: Record<string, { content: string }>; message: string }): Promise<Preview> {
  const { token, owner, repo, base } = opts
  const octokit = getOctokit(token)
  const waiting = await openPreview(opts)
  if (!waiting) {
    // The branch is ours alone. With nothing waiting on it, it starts again from what was last pushed or promoted.
    try {
      await octokit.git.createRef({ owner, repo, ref: `refs/heads/${PREVIEW_BRANCH}`, sha: opts.since })
    } catch {
      await octokit.git.updateRef({ owner, repo, ref: `heads/${PREVIEW_BRANCH}`, sha: opts.since, force: true })
    }
  }
  const commit = await pushFilesToGitHub({ token, owner, repo, branch: PREVIEW_BRANCH, files: opts.files, message: opts.message })
  if (waiting) return { ...waiting, sha: commit.sha }
  const { data } = await octokit.pulls.create({ owner, repo, head: PREVIEW_BRANCH, base, title: opts.message.slice(0, 120), body: 'A preview sent from WyberAi. Promote it there, or merge it here, to put it live.' })
  return { number: data.number, url: data.html_url, sha: commit.sha }
}

/**
 * `seen` is the preview commit the person was shown: anything pushed to the branch after that is not merged unseen.
 * `current` says whether the main branch was still where WyberAi last left it. If not, GitHub has work the editor does
 * not, and the caller must not treat the merged commit as the editor's own.
 */
export async function promote(opts: Where & { since: string | null; seen: string }): Promise<{ sha: string; current: boolean }> {
  const { token, owner, repo, base } = opts
  const octokit = getOctokit(token)
  const waiting = await openPreview(opts)
  if (!waiting) throw new ShipError('There is nothing waiting to go live. Push to preview first.')
  const before = await getBranchHead(token, owner, repo, base)
  let sha: string
  try {
    sha = (await octokit.pulls.merge({ owner, repo, pull_number: waiting.number, sha: opts.seen })).data.sha
  } catch (e) {
    const status = (e as { status?: number }).status
    if (status === 405 || status === 409) throw new ShipError('GitHub will not merge this: the preview changed since you saw it, or it clashes with edits made on GitHub. Push to preview again, or open it on GitHub.')
    throw e
  }
  await octokit.git.deleteRef({ owner, repo, ref: `heads/${PREVIEW_BRANCH}` }).catch(() => {})
  return { sha, current: before === opts.since }
}
