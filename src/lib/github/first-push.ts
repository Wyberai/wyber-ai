// The first push to a repository has no earlier commit to compare against, so the usual "GitHub has changed" check
// cannot run. Linking a repository that already has code and pushing would replace files without a word. This finds
// which files on the branch the push would change.

import { createHash } from 'node:crypto'
import { getOctokit } from './client'
import { getBranchHead } from './pull'

/** The id git gives a file's content, so contents can be compared without downloading them. */
export const blobSha = (content: string): string => {
  const bytes = Buffer.from(content, 'utf8')
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')
}

/** Paths already on the branch with different content, or null when there are too many files to check. */
export async function filesAPushWouldReplace(
  token: string, owner: string, repo: string, branch: string, files: Record<string, { content?: string } | string>,
): Promise<string[] | null> {
  if (!Object.keys(files).length) return [] // nothing to send, so nothing to replace
  let head: string
  try { head = await getBranchHead(token, owner, repo, branch) } catch (e) {
    const status = (e as { status?: number }).status
    if (status === 404 || status === 409) return [] // no such branch yet, or an empty repository
    throw e
  }
  const { data } = await getOctokit(token).git.getTree({ owner, repo, tree_sha: head, recursive: '1' })
  if (data.truncated) return null
  const there = new Map(data.tree.filter(item => item.type === 'blob').map(item => [item.path as string, item.sha as string]))
  return Object.entries(files).filter(([path, file]) => {
    const existing = there.get(path)
    return existing !== undefined && existing !== blobSha(typeof file === 'string' ? file : file.content ?? '')
  }).map(([path]) => path)
}

export const replaceWarning = (paths: string[] | null): string => {
  const what = paths === null ? 'This branch has too many files to check, so a push could replace some of them.'
    : `This branch already has different versions of ${paths.length === 1 ? 'a file' : `${paths.length} files`} that your push would replace (${paths.slice(0, 5).join(', ')}${paths.length > 5 ? ', …' : ''}).`
  return `${what} Send a pull request to review the differences first, or push anyway to replace them.`
}
