// Push to preview and Promote to live, through the real route, against a stand-in GitHub that keeps branches and pull requests.
import fs from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { makeFakeDb, type Tables } from '@/lib/agency/fake-db'
import { readyToHost } from '@/lib/github/ready-to-host'
import { repoNames } from '@/lib/github/repo-name'
import { renderWebsite } from '@/lib/website-spec/render'

const sha = (n: number) => n.toString(16).padStart(40, '0')
let branches: Record<string, string>
let pulls: { number: number; open: boolean; base: string }[]
let pushed: Record<string, { content: string }>[]
let count = 100
let clash = false

const octokit = {
  git: {
    getRef: async ({ ref }: { ref: string }) => ({ data: { object: { sha: branches[ref.replace('heads/', '')] } } }),
    createRef: async ({ ref, sha: at }: { ref: string; sha: string }) => { const b = ref.replace('refs/heads/', ''); if (branches[b]) throw new Error('Reference already exists'); branches[b] = at },
    updateRef: async ({ ref, sha: at }: { ref: string; sha: string }) => { branches[ref.replace('heads/', '')] = at },
    deleteRef: async ({ ref }: { ref: string }) => { delete branches[ref.replace('heads/', '')] },
  },
  pulls: {
    list: async () => ({ data: pulls.filter(p => p.open).map(p => ({ number: p.number, html_url: `https://github.test/pr/${p.number}`, head: { sha: branches['wyber-preview'] } })) }),
    create: async ({ base }: { base: string }) => { const number = pulls.length + 1; pulls.push({ number, open: true, base }); return { data: { number, html_url: `https://github.test/pr/${number}` } } },
    merge: async ({ pull_number, sha: seen }: { pull_number: number; sha: string }) => {
      if (clash || seen !== branches['wyber-preview']) throw Object.assign(new Error('Head branch was modified'), { status: 409 })
      pulls[pull_number - 1].open = false
      branches.main = sha(++count)
      return { data: { sha: branches.main } }
    },
  },
  repos: { listDeployments: async () => ({ data: [{ id: 1 }] }), listDeploymentStatuses: async () => ({ data: [{ state: 'success', environment_url: 'https://preview.example.dev' }] }) },
}
vi.mock('@/lib/github/client', () => ({
  getOctokit: () => octokit,
  pushFilesToGitHub: async ({ branch, files }: { branch: string; files: Record<string, { content: string }> }) => { branches[branch] = sha(++count); pushed.push(files); return { sha: branches[branch], url: 'u' } },
  listUserRepos: async () => [], createRepo: async () => ({}), getPushableRepo: async () => null, isPrivateRepo: async () => true,
}))
vi.mock('@/lib/github/first-push', () => ({ filesAPushWouldReplace: async () => [], replaceWarning: () => '' }))
let tables: Tables
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'OWNER' } } }) } }),
  createAdminClient: async () => makeFakeDb(tables),
}))

const post = async (body: Record<string, unknown>) => {
  const res = await (await import('./route')).POST(new NextRequest('https://x.test/api/github', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ projectId: 'p', ...body }) }))
  return { status: res.status, data: await res.json() }
}
const files = { 'src/App.tsx': { content: 'export default function App() { return <h1>Sweet Crumb</h1> }' } }
const saved = () => tables.projects[0].last_commit_sha as string | null

beforeEach(() => {
  branches = { main: sha(1) }; pulls = []; pushed = []; clash = false
  tables = {
    projects: [{ id: 'p', user_id: 'OWNER', github_repo: 'o/r', github_branch: 'main', last_commit_sha: null, name: 'Sweet Crumb', project_type: 'website', is_public: false }],
    github_connections: [{ user_id: 'OWNER', access_token: 't' }],
    organization_members: [], project_collaborators: [],
  }
})

describe('push to preview, then promote', () => {
  it('first push goes to main; later pushes wait in one preview until promoted', async () => {
    const first = await post({ action: 'preview', files })
    expect(first.data.sha).toBe(branches.main)
    expect(saved()).toBe(branches.main)
    const live = branches.main

    const one = await post({ action: 'preview', files })
    const two = await post({ action: 'preview', files })
    expect(pulls).toHaveLength(1)
    expect(two.data.preview.number).toBe(one.data.preview.number)
    expect(branches.main).toBe(live) // nothing live has changed

    const status = await post({ action: 'ship_status' })
    expect(status.data.preview.siteUrl).toBe('https://preview.example.dev')

    const done = await post({ action: 'promote', headSha: status.data.preview.sha })
    expect(done.data.current).toBe(true)
    expect(saved()).toBe(branches.main)
    expect(branches['wyber-preview']).toBeUndefined()
    expect((await post({ action: 'ship_status' })).data.preview).toBeNull()
  })

  it('will not merge a preview that changed after the person saw it', async () => {
    tables.projects[0].last_commit_sha = branches.main
    const seen = (await post({ action: 'preview', files })).data.preview.sha
    await post({ action: 'preview', files })
    const res = await post({ action: 'promote', headSha: seen })
    expect(res.status).toBe(400)
    expect(res.data.error).toMatch(/Push to preview again/)
    expect(branches.main).toBe(sha(1))
  })

  it('keeps edits made on GitHub visible: they are not counted as already here', async () => {
    tables.projects[0].last_commit_sha = sha(1)
    const p = (await post({ action: 'preview', files })).data.preview
    branches.main = sha(55) // someone edited on GitHub
    const res = await post({ action: 'promote', headSha: p.sha })
    expect(res.data.current).toBe(false)
    expect(saved()).toBe(sha(1))
  })

  it('says so when there is nothing to promote', async () => {
    const res = await post({ action: 'promote', headSha: sha(9) })
    expect(res.data.error).toMatch(/nothing waiting/)
  })

  it('is for the project owner only', async () => {
    tables.projects[0].user_id = 'SOMEONE_ELSE'
    expect((await post({ action: 'promote', headSha: sha(9) })).status).toBeGreaterThanOrEqual(403)
  })

  it('never lets a live key out through a preview', async () => {
    tables.projects[0].last_commit_sha = sha(1)
    const res = await post({ action: 'preview', files: { 'src/App.tsx': { content: `const k = "sk_live_${'a1B2'.repeat(8)}"; export default function App() { return null }` } } })
    expect(res.status).toBe(400)
    expect(pushed).toHaveLength(0)
  })
})

describe('what is pushed can be built by a host', () => {
  it('adds the package list, entry points and build settings to a web project', async () => {
    const saved = JSON.parse(fs.readFileSync('src/lib/release-check/fixtures/bakery-site.json', 'utf8')) as { site: Parameters<typeof renderWebsite> }
    const out = readyToHost(renderWebsite(...saved.site).files as unknown as Record<string, { content: string }>)
    expect(Object.keys(out)).toEqual(expect.arrayContaining(['package.json', 'index.html', 'src/main.tsx', 'vercel.json', 'vite.config.js']))
    expect(out['vercel.json'].content).toContain('npx vite build')
    // HOST_OUT=<folder> writes the files, to install and build them for real.
    if (process.env.HOST_OUT) for (const [path, f] of Object.entries(out)) {
      const at = `${process.env.HOST_OUT}/${path}`
      fs.mkdirSync(at.slice(0, at.lastIndexOf('/')), { recursive: true })
      fs.writeFileSync(at, typeof f === 'string' ? f : f.content)
    }
  })
  it('leaves other kinds of repository alone', () => {
    const next = { 'src/App.tsx': { content: 'x' }, 'package.json': { content: '{"dependencies":{"next":"16.0.0"}}' } }
    expect(readyToHost(next)).toBe(next)
    const plain = { 'index.html': { content: '<h1>Hi</h1>' } }
    expect(readyToHost(plain)).toBe(plain)
  })
  it('names a new repository after the project', () => {
    expect(repoNames('Sweet Crumb!')[0]).toBe('sweet-crumb')
    expect(repoNames('')[0]).toBe('my-app')
  })
})
