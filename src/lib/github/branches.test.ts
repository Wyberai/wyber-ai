import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'node:fs'
import { isBranchName, listBranches, createBranch, switchBranch, BranchError } from './branches'

// Against a made-up GitHub. Nothing here reaches a real repository.

let refs: Record<string, string>
let shared: string | undefined
let created: { ref: string; sha: string }[]
let compared: string[]
let failWith: number | null

vi.mock('./client', () => ({
  getOctokit: () => ({
    git: {
      getRef: async ({ ref }: { ref: string }) => ({ data: { object: { sha: refs[ref.replace('heads/', '')] } } }),
      createRef: async (args: { ref: string; sha: string }) => {
        if (failWith) throw Object.assign(new Error('nope'), { status: failWith })
        created.push({ ref: args.ref, sha: args.sha })
      },
    },
    repos: {
      listBranches: async () => ({ data: Object.keys(refs).map(name => ({ name })) }),
      compareCommitsWithBasehead: async ({ basehead }: { basehead: string }) => {
        compared.push(basehead)
        if (failWith) throw Object.assign(new Error('nope'), { status: failWith })
        return { data: { merge_base_commit: shared ? { sha: shared } : undefined } }
      },
    },
  }),
}))

beforeEach(() => { refs = { main: 'aaa', feature: 'bbb' }; shared = 'fork'; created = []; compared = []; failWith = null })
const repo = { token: 't', owner: 'o', repo: 'r' }

describe('branch names', () => {
  it.each(['main', 'feature/login', 'v1.2', 'fix_this-now'])('accepts %s', name => expect(isBranchName(name)).toBe(true))
  it.each(['', ' ', 'a b', '-x', '.x', 'x.', 'x/', '/x', 'a..b', 'a//b', 'a.lock', 'a/.b', 'a~1', 'a^', 'a:b', 'a?', 'a*', 'a[0]', 'x'.repeat(101)])(
    'refuses %j', name => expect(isBranchName(name)).toBe(false))
})

describe('listing', () => {
  it('names the branches', async () => expect(await listBranches('t', 'o', 'r')).toEqual({ branches: ['main', 'feature'], more: false }))
})

describe('a new branch', () => {
  it('starts at the last push, not at whatever main has since become', async () => {
    expect(await createBranch({ ...repo, branch: 'new', since: 'last', from: 'main' })).toEqual({ lastCommitSha: 'last' })
    expect(created).toEqual([{ ref: 'refs/heads/new', sha: 'last' }])
  })
  it('starts at the current branch when nothing has been pushed', async () => {
    expect(await createBranch({ ...repo, branch: 'new', since: null, from: 'main' })).toEqual({ lastCommitSha: null })
    expect(created[0].sha).toBe('aaa')
  })
  it('refuses a bad name without asking GitHub, and explains a taken one', async () => {
    await expect(createBranch({ ...repo, branch: 'a b', since: 'last', from: 'main' })).rejects.toThrow(BranchError)
    expect(created).toEqual([])
    failWith = 422
    await expect(createBranch({ ...repo, branch: 'feature', since: 'last', from: 'main' })).rejects.toThrow(/already exist/)
  })
})

describe('switching', () => {
  it('compares from the commit both branches share, so the push check still works', async () => {
    expect(await switchBranch({ ...repo, branch: 'feature', since: 'last' })).toEqual({ lastCommitSha: 'fork' })
    expect(compared).toEqual(['last...feature'])
  })
  it('refuses when nothing has been pushed: the push check would be off', async () => {
    await expect(switchBranch({ ...repo, branch: 'feature', since: null })).rejects.toThrow(/without warning/)
  })
  it('refuses a branch with no shared history, or one that is not there', async () => {
    shared = undefined
    await expect(switchBranch({ ...repo, branch: 'feature', since: 'last' })).rejects.toThrow(BranchError)
    failWith = 404
    await expect(switchBranch({ ...repo, branch: 'gone', since: 'last' })).rejects.toThrow(/not found/)
  })
})

describe('the editor and server', () => {
  const read = (path: string) => fs.readFileSync(path, 'utf8')
  it('saves the branch and its last commit in one write, after the ownership checks', () => {
    const route = read('src/app/api/github/route.ts')
    expect(route).toContain("update({ github_branch: name, last_commit_sha: lastCommitSha })")
    expect(route.indexOf("action === 'switch_branch'")).toBeGreaterThan(route.indexOf('project.user_id !== user.id'))
  })
  it('shows the branch control and drops an old list of changes after a switch', () => {
    const panel = read('src/components/github/GitHubPanel.tsx')
    expect(panel).toContain('<GitHubBranches ')
    expect(panel).toContain('key={`${currentRepo}:${branch}`}')
  })
})
