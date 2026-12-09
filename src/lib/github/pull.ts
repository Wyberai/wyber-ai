// What changed on GitHub since WyberAi last pushed or pulled. Nothing here writes anywhere: the editor shows these and
// the person chooses what to bring in.

import { getOctokit } from './client'
import { GitHubNotice } from './notice'

export const MAX_PULL_FILES = 100
const MAX_FILE_BYTES = 300_000

export interface PulledChange {
  path: string
  status: 'added' | 'changed' | 'removed'
  /** The file on GitHub now. Null when it was removed. */
  content: string | null
  /** The file as it was at the last push or pull. Null when it did not exist then. */
  baseContent: string | null
}

export interface PullResult {
  headSha: string
  changes: PulledChange[]
  /** Files that cannot be brought in, with the reason. */
  skipped: { path: string; reason: string }[]
}

export async function getBranchHead(token: string, owner: string, repo: string, branch: string): Promise<string> {
  const { data } = await getOctokit(token).git.getRef({ owner, repo, ref: `heads/${branch}` })
  return data.object.sha
}

/** Env files hold secrets, and must not be copied into a project that can be published. */
const isEnvFile = (path: string): boolean => /(^|\/)\.env(\.|$)/.test(path) && !/\.(example|sample|template)$/.test(path)

export async function changesSince(token: string, owner: string, repo: string, branch: string, baseSha: string): Promise<PullResult> {
  const octokit = getOctokit(token)
  const headSha = await getBranchHead(token, owner, repo, branch)
  if (headSha === baseSha) return { headSha, changes: [], skipped: [] }

  const { data } = await octokit.repos.compareCommitsWithBasehead({ owner, repo, basehead: `${baseSha}...${headSha}` })
  const files = data.files ?? []
  // A partial list would look complete and let a later push overwrite the rest.
  if (files.length > MAX_PULL_FILES) throw new GitHubNotice(`More than ${MAX_PULL_FILES} files changed on GitHub, which is too many to bring in here`)

  const read = async (path: string, ref: string): Promise<{ content: string } | { reason: string }> => {
    const { data: file } = await octokit.repos.getContent({ owner, repo, path, ref })
    if (Array.isArray(file) || file.type !== 'file') return { reason: 'not a normal file' }
    if (file.size > MAX_FILE_BYTES) return { reason: 'too large' }
    const content = Buffer.from(file.content, 'base64').toString('utf8')
    if (content.includes('\u0000') || content.includes('�')) return { reason: 'not a text file' }
    return { content }
  }

  const changes: PulledChange[] = []
  const skipped: PullResult['skipped'] = []
  for (const f of files) {
    // A rename is the old file removed and the new one added.
    const parts: { path: string; status: PulledChange['status'] }[] = f.status === 'renamed' && f.previous_filename
      ? [{ path: f.previous_filename, status: 'removed' }, { path: f.filename, status: 'added' }]
      : [{ path: f.filename, status: f.status === 'removed' ? 'removed' : f.status === 'added' ? 'added' : 'changed' }]
    for (const { path, status } of parts) {
      if (isEnvFile(path)) { skipped.push({ path, reason: 'environment files are never copied into a project' }); continue }
      let content: string | null = null
      let baseContent: string | null = null
      if (status !== 'removed') {
        const now = await read(path, headSha)
        if ('reason' in now) { skipped.push({ path, reason: now.reason }); continue }
        content = now.content
      }
      if (status !== 'added') {
        const before = await read(path, baseSha)
        if ('content' in before) baseContent = before.content
      }
      changes.push({ path, status, content, baseContent })
    }
  }
  return { headSha, changes, skipped }
}
