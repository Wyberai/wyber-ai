// Sending the project to GitHub for review: a new branch and a pull request, leaving the main branch alone.

import { getOctokit, pushFilesToGitHub } from './client'
import { getBranchHead } from './pull'

export const reviewBranchName = (now: Date = new Date()): string => `wyber/${now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}`

export interface PullRequestResult {
  url: string
  branch: string
}

/**
 * `since` is the commit WyberAi last pushed or pulled. The branch starts there, so GitHub merges edits made on the main
 * branch since then, and shows a conflict where both sides changed the same lines, instead of the request undoing them.
 */
export async function openPullRequest(opts: {
  token: string; owner: string; repo: string; base: string; since: string | null; files: Record<string, { content: string }>; message: string; branch?: string
}): Promise<PullRequestResult> {
  const { token, owner, repo, base } = opts
  const octokit = getOctokit(token)
  const from = opts.since ?? await getBranchHead(token, owner, repo, base)
  const branch = opts.branch ?? reviewBranchName()
  await octokit.git.createRef({ owner, repo, ref: `refs/heads/${branch}`, sha: from })
  try {
    await pushFilesToGitHub({ token, owner, repo, branch, files: opts.files, message: opts.message })
    const { data } = await octokit.pulls.create({ owner, repo, head: branch, base, title: opts.message.slice(0, 120), body: 'Sent from WyberAi for review. Merge it when you are happy with the changes.' })
    return { url: data.html_url, branch }
  } catch (err) {
    // Do not leave a half-made branch behind.
    await octokit.git.deleteRef({ owner, repo, ref: `heads/${branch}` }).catch(() => {})
    throw err
  }
}
