import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { makeFakeDb, type Tables } from '@/lib/agency/fake-db'
import { planPull, applyPull } from '@/lib/github/apply-pull'
import type { PulledChange } from '@/lib/github/pull'

const BASE = 'a'.repeat(40)
const HEAD = 'b'.repeat(40)
let head = HEAD
let tables: Tables
const calls: string[] = []
let compared: { filename: string; status: string; previous_filename?: string }[] = []
let blobs: Record<string, string> = {}

let refuseRequest = false
const octokit = {
  git: {
    getRef: async () => ({ data: { object: { sha: head } } }),
    createRef: async ({ ref, sha }: { ref: string; sha: string }) => { calls.push(`createRef ${ref.replace(/\d{8}-\d{6}/, 'TIME')} ${sha}`) },
    deleteRef: async () => { calls.push('deleteRef') },
  },
  pulls: { create: async ({ base }: { base: string }) => { if (refuseRequest) throw new Error('Validation Failed'); calls.push(`pr into ${base}`); return { data: { html_url: 'https://github.test/pr/1' } } } },
  repos: {
    compareCommitsWithBasehead: async () => ({ data: { files: compared } }),
    getContent: async ({ path, ref }: { path: string; ref: string }) => {
      const body = blobs[`${ref === BASE ? 'base' : 'head'}:${path}`]
      if (body === undefined) throw Object.assign(new Error('Not Found'), { status: 404 })
      return { data: { type: 'file', size: body.length, content: Buffer.from(body).toString('base64') } }
    },
  },
}
vi.mock('@/lib/github/client', () => ({
  getOctokit: () => octokit,
  pushFilesToGitHub: async () => { calls.push('push'); return { sha: 'c'.repeat(40), url: 'u' } },
  listUserRepos: async () => [], createRepo: async () => ({}), getPushableRepo: async () => null, isPrivateRepo: async () => false,
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'OWNER' } } }) } }),
  createAdminClient: async () => makeFakeDb(tables),
}))

const post = async (body: Record<string, unknown>) => {
  const res = await (await import('./route')).POST(new NextRequest('https://x.test/api/github', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ projectId: 'p', ...body }) }))
  return { status: res.status, data: await res.json() }
}

beforeEach(() => {
  head = HEAD; calls.length = 0; compared = []; blobs = {}; refuseRequest = false
  tables = {
    projects: [{ id: 'p', user_id: 'OWNER', github_repo: 'o/r', github_branch: 'main', last_commit_sha: BASE, name: 'n', project_type: 'app', is_public: false }],
    github_connections: [{ user_id: 'OWNER', access_token: 't' }],
    organization_members: [], project_collaborators: [],
  }
})

describe('pushing when GitHub has newer commits', () => {
  it('stops instead of replacing them', async () => {
    const res = await post({ action: 'push', files: {} })
    expect(res.status).toBe(409)
    expect(res.data.behind).toBe(true)
    expect(calls).toEqual([])
  })
  it('pushes when the person chooses to', async () => {
    expect((await post({ action: 'push', files: {}, force: true })).status).toBe(200)
    expect(calls).toEqual(['push'])
  })
  it('pushes as before when nothing changed there, or nothing was pushed yet', async () => {
    head = BASE
    expect((await post({ action: 'push', files: {} })).status).toBe(200)
    head = HEAD; tables.projects[0].last_commit_sha = null
    expect((await post({ action: 'push', files: {} })).status).toBe(200)
  })
})

describe('sending as a pull request', () => {
  it('branches from the last pushed commit, so newer GitHub edits are merged and not undone', async () => {
    const res = await post({ action: 'pull_request', files: {} })
    expect(res.data.pullRequest.url).toBe('https://github.test/pr/1')
    expect(calls).toEqual([`createRef refs/heads/wyber/TIME ${BASE}`, 'push', 'pr into main'])
    expect(tables.projects[0].last_commit_sha).toBe(BASE) // the main branch has not changed
  })
  it('starts from the branch head before any push', async () => {
    tables.projects[0].last_commit_sha = null
    await post({ action: 'pull_request', files: {} })
    expect(calls[0]).toContain(HEAD)
  })
  it('removes the branch when the request cannot be created', async () => {
    refuseRequest = true
    expect((await post({ action: 'pull_request', files: {} })).status).toBe(502)
    expect(calls.at(-1)).toBe('deleteRef')
  })
  it('is stopped by the exposed-key check like a push', async () => {
    const res = await post({ action: 'pull_request', files: { 'a.ts': { content: 'const k = "sk_live_' + 'a1B2c3D4e5F6g7H8i9J0k1L2"' } } })
    expect(res.status).toBe(400)
    expect(calls).toEqual([])
  })
})

describe('getting changes from GitHub', () => {
  it('returns each change with its earlier version, and leaves out env, binary and unreadable files', async () => {
    compared = [
      { filename: 'src/App.tsx', status: 'modified' }, { filename: 'new.ts', status: 'added' }, { filename: 'old.ts', status: 'removed' },
      { filename: 'b.ts', status: 'renamed', previous_filename: 'a.ts' }, { filename: '.env', status: 'added' }, { filename: 'logo.png', status: 'added' },
    ]
    blobs = { 'head:src/App.tsx': 'two', 'base:src/App.tsx': 'one', 'head:new.ts': 'n', 'base:old.ts': 'o', 'head:b.ts': 'r', 'base:a.ts': 'r', 'head:logo.png': 'PNG\u0000' }
    const { data } = await post({ action: 'pull_preview' })
    expect(data.headSha).toBe(HEAD)
    expect(data.changes.map((c: PulledChange) => [c.path, c.status, c.content, c.baseContent])).toEqual([
      ['src/App.tsx', 'changed', 'two', 'one'], ['new.ts', 'added', 'n', null], ['old.ts', 'removed', null, 'o'], ['a.ts', 'removed', null, 'r'], ['b.ts', 'added', 'r', null],
    ])
    expect(data.skipped.map((s: { path: string }) => s.path)).toEqual(['.env', 'logo.png'])
    expect(tables.projects[0].last_commit_sha).toBe(BASE) // looking changes nothing
  })
  it('refuses a list too long to show in full', async () => {
    compared = Array.from({ length: 101 }, (_, i) => ({ filename: `f${i}`, status: 'added' }))
    expect((await post({ action: 'pull_preview' })).status).toBe(502)
  })
  it('needs an earlier push to compare with', async () => {
    tables.projects[0].last_commit_sha = null
    expect((await post({ action: 'pull_preview' })).status).toBe(400)
  })
  it('records only a real commit id', async () => {
    expect((await post({ action: 'pull_done', headSha: 'nonsense' })).status).toBe(400)
    expect((await post({ action: 'pull_done', headSha: HEAD })).status).toBe(200)
    expect(tables.projects[0].last_commit_sha).toBe(HEAD)
  })
})

describe('what a pull does to the project', () => {
  const change = (path: string, content: string | null, baseContent: string | null): PulledChange => ({ path, content, baseContent, status: content === null ? 'removed' : baseContent === null ? 'added' : 'changed' })

  it('marks a clash only where the project differs from the last push', () => {
    const plan = planPull({ same: 'x', untouched: 'old', edited: 'mine', gone: 'old', kept: 'mine', both: 'mine' }, [
      change('same', 'x', 'old'), change('untouched', 'new', 'old'), change('edited', 'new', 'old'), change('gone', null, 'old'),
      change('kept', null, 'old'), change('both', 'theirs', null), change('fresh', 'f', null), change('neverHad', null, 'z'),
    ])
    expect(plan.map(c => [c.path, c.conflict])).toEqual([['untouched', false], ['edited', true], ['gone', false], ['kept', true], ['both', true], ['fresh', false]])
  })
  it('ignores line-ending differences', () => {
    expect(planPull({ a: 'one\ntwo' }, [change('a', 'new', 'one\r\ntwo')])[0].conflict).toBe(false)
  })
  it('applies only what was chosen, without touching the original', () => {
    const local = { a: '1', b: '2' }
    const [a, b] = planPull(local, [change('a', 'A', '1'), change('b', null, '2')])
    expect(applyPull(local, [a])).toEqual({ a: 'A', b: '2' })
    expect(applyPull(local, [a, b])).toEqual({ a: 'A' })
    expect(local).toEqual({ a: '1', b: '2' })
  })
})
