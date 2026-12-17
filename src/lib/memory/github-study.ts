// "Learn from my GitHub": the same notes as from WyberAi projects, from repositories the person picks. Only two things are
// fetched: the list of file names, and package.json. No other file's contents are ever requested.

import { getOctokit, listUserRepos } from '@/lib/github/client'
import type { StudiedProject } from './learn'

export const MAX_REPOS = 5
const MAX_PATHS = 5000
const MAX_PACKAGE_FILE = 200_000

/** Only repositories that are in the person's own list are read, whatever names were sent. */
export async function studyRepos(token: string, chosen: string[]): Promise<{ projects: StudiedProject[]; unread: string[] }> {
  const mine = new Map((await listUserRepos(token)).map(r => [r.full_name, r]))
  const projects: StudiedProject[] = []
  const unread: string[] = []
  for (const fullName of [...new Set(chosen)].slice(0, MAX_REPOS)) {
    const repo = mine.get(fullName)
    if (!repo) { unread.push(fullName); continue }
    try {
      const [owner, name] = fullName.split('/')
      const api = getOctokit(token)
      const { data: tree } = await api.git.getTree({ owner, repo: name, tree_sha: repo.default_branch ?? 'main', recursive: 'true' })
      const entries = tree.tree.filter(e => e.type === 'blob' && typeof e.path === 'string').slice(0, MAX_PATHS)
      const files: StudiedProject['files'] = Object.fromEntries(entries.map(e => [e.path as string, '']))
      const pkg = entries.find(e => e.path === 'package.json')
      if (pkg?.sha && (pkg.size ?? 0) <= MAX_PACKAGE_FILE) {
        const { data: blob } = await api.git.getBlob({ owner, repo: name, file_sha: pkg.sha })
        files['package.json'] = Buffer.from(blob.content, 'base64').toString('utf8')
      }
      projects.push({ name: fullName, files })
    } catch (e) {
      console.warn('[learn-github] could not read a repository:', String(e).slice(0, 120))
      unread.push(fullName)
    }
  }
  return { projects, unread }
}
