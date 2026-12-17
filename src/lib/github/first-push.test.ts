import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'node:fs'
import { blobSha, filesAPushWouldReplace, replaceWarning } from './first-push'

let tree: { path: string; type: string; sha: string }[]
let truncated: boolean
let headFails: number | null

vi.mock('./client', () => ({
  getOctokit: () => ({
    git: {
      getRef: async () => { if (headFails) throw Object.assign(new Error('x'), { status: headFails }); return { data: { object: { sha: 'head' } } } },
      getTree: async () => ({ data: { tree, truncated } }),
    },
  }),
}))
beforeEach(() => { tree = []; truncated = false; headFails = null })
const check = (files: Record<string, { content: string }>) => filesAPushWouldReplace('t', 'o', 'r', 'main', files)

describe('the first push to a repository', () => {
  // Known value: `echo "hello" | git hash-object --stdin`.
  it('identifies content the way git does', () => expect(blobSha('hello\n')).toBe('ce013625030ba8dba906f756967f9e9ca394464a'))
  it('names only files that exist there with different content', async () => {
    tree = [
      { path: 'same.js', type: 'blob', sha: blobSha('a') }, { path: 'differs.js', type: 'blob', sha: blobSha('theirs') },
      { path: 'only-there.js', type: 'blob', sha: blobSha('x') }, { path: 'src', type: 'tree', sha: 'dir' },
    ]
    expect(await check({ 'same.js': { content: 'a' }, 'differs.js': { content: 'mine' }, 'new.js': { content: 'n' } })).toEqual(['differs.js'])
  })
  it.each([404, 409])('has nothing to replace on a missing branch or empty repository (%i)', async status => {
    headFails = status
    expect(await check({ 'a.js': { content: 'a' } })).toEqual([])
  })
  it('passes on any other GitHub failure instead of treating it as safe', async () => {
    headFails = 500
    await expect(check({ 'a.js': { content: 'a' } })).rejects.toThrow()
  })
  it('does not call a very large branch safe', async () => {
    truncated = true
    expect(await check({ 'a.js': { content: 'a' } })).toBeNull()
    expect(replaceWarning(null)).toContain('too many files to check')
  })
  it('names a few of the files in the warning', () => {
    expect(replaceWarning(['a', 'b', 'c', 'd', 'e', 'f'])).toContain('6 files that your push would replace (a, b, c, d, e, …)')
    expect(replaceWarning(['a'])).toContain('a file that your push would replace (a)')
  })
  it('is checked by the push before anything is sent, unless the person chose to push anyway', () => {
    const route = fs.readFileSync('src/app/api/github/route.ts', 'utf8')
    expect(route).toContain("action !== 'pull_request' && !project.last_commit_sha && force !== true")
    expect(route.indexOf('filesAPushWouldReplace(')).toBeLessThan(route.indexOf('pushFilesToGitHub({'))
  })
})
