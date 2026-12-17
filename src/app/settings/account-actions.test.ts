import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'node:fs'
import { NextRequest } from 'next/server'
import { hasPaidPlan } from './account-actions'

// The server side of the Settings buttons, against a made-up database. Nothing here reaches a real account.

type Row = Record<string, unknown>
let tables: Record<string, Row[]>
let user: { id: string; email: string } | null
let removed: string[]
let stuck: Record<string, string>
let broken: string[]
let authDeleted: string[]

function query(table: string, action: 'select' | 'delete') {
  const filters: ((r: Row) => boolean)[] = []
  const run = () => {
    if (broken.includes(`${action}:${table}`)) return { data: null, error: { message: 'boom' } }
    const hit = (tables[table] ?? []).filter(r => filters.every(f => f(r)))
    if (action === 'delete') {
      tables[table] = tables[table].filter(r => !hit.includes(r))
      // What the real database cascades.
      if (table === 'projects') tables.cloud_databases = tables.cloud_databases.filter(d => !hit.some(p => p.id === d.wyber_project_id))
    }
    return { data: hit, error: null }
  }
  const q = {
    eq: (k: string, v: unknown) => { filters.push(r => r[k] === v); return q },
    in: (k: string, v: unknown[]) => { filters.push(r => v.includes(r[k])); return q },
    limit: () => q,
    then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad),
  }
  return q
}
const db = () => ({
  auth: { getUser: async () => ({ data: { user } }), admin: { deleteUser: async (id: string) => { authDeleted.push(id); return { error: null } } } },
  from: (table: string) => ({ select: () => query(table, 'select'), delete: () => query(table, 'delete') }),
})
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => db(), createAdminClient: async () => db(), createServiceClient: () => db() }))
vi.mock('@/lib/google-cloud-sql', () => ({
  deleteCloudSQLInstance: async (name: string) => { if (stuck[name]) throw new Error(stuck[name]); removed.push(name) },
}))

beforeEach(() => {
  user = { id: 'me', email: 'me@x.test' }
  removed = []; stuck = {}; broken = []; authDeleted = []
  tables = {
    profiles: [{ id: 'me' }, { id: 'them' }],
    projects: [
      { id: 'p1', user_id: 'me', org_id: null }, { id: 'p2', user_id: 'me', org_id: null },
      { id: 'team', user_id: 'me', org_id: 'o1' }, { id: 'other', user_id: 'them', org_id: null },
    ],
    cloud_databases: [
      { wyber_project_id: 'p1', user_id: 'me', gcp_instance_name: 'db-p1' },
      { wyber_project_id: 'team', user_id: 'me', gcp_instance_name: 'db-team' },
      { wyber_project_id: 'other', user_id: 'them', gcp_instance_name: 'db-other' },
    ],
    github_connections: [{ user_id: 'me' }, { user_id: 'them' }],
  }
})

const ids = (table: string, key = 'id') => tables[table].map(r => r[key])
const json = (body: unknown) => new NextRequest('https://x.test/a', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const all = () => import('@/app/api/projects/delete-all/route')
const account = () => import('@/app/api/account/delete/route')
const single = () => import('@/app/api/projects/route')
const github = () => import('@/app/api/auth/github/route')

describe('a signed-out visitor', () => {
  it('can delete nothing', async () => {
    user = null
    const results = [(await (await all()).GET()).status, (await (await all()).POST(json({ confirm: 'DELETE' }))).status, (await (await account()).DELETE()).status, (await (await github()).DELETE()).status]
    expect(results).toEqual([401, 401, 401, 401])
    expect([tables.projects.length, tables.profiles.length, tables.github_connections.length, removed.length]).toEqual([4, 2, 2, 0])
  })
})

describe('Delete all projects', () => {
  it('says how many will go, and how many team projects stay', async () => {
    expect(await (await (await all()).GET()).json()).toEqual({ count: 2, teamCount: 1 })
  })
  it('does nothing without the typed confirmation', async () => {
    for (const body of [{}, { confirm: 'delete' }, { confirm: true }, null]) expect((await (await all()).POST(json(body))).status).toBe(400)
    expect(tables.projects).toHaveLength(4)
    expect(removed).toEqual([])
  })
  it("deletes only my personal projects and only their databases", async () => {
    expect(await (await (await all()).POST(json({ confirm: 'DELETE' }))).json()).toEqual({ deleted: 2, kept: 0 })
    expect(ids('projects')).toEqual(['team', 'other'])
    expect(removed).toEqual(['db-p1'])
  })
  it('keeps a project whose database could not be removed, and deletes the rest', async () => {
    stuck['db-p1'] = 'quota exceeded'
    expect(await (await (await all()).POST(json({ confirm: 'DELETE' }))).json()).toEqual({ deleted: 1, kept: 1 })
    expect(ids('projects')).toEqual(['p1', 'team', 'other'])
    expect(ids('cloud_databases', 'gcp_instance_name')).toContain('db-p1')
  })
  it('treats a database that is already gone as removed', async () => {
    stuck['db-p1'] = 'instance does not exist'
    expect(await (await (await all()).POST(json({ confirm: 'DELETE' }))).json()).toEqual({ deleted: 2, kept: 0 })
  })
  it.each(['select:projects', 'select:cloud_databases'])('deletes nothing when %s fails', async what => {
    broken = [what]
    expect((await (await all()).POST(json({ confirm: 'DELETE' }))).status).toBe(500)
    expect(tables.projects).toHaveLength(4)
  })
})

describe('Delete one project (same shutdown rule)', () => {
  const del = async (projectId: string) => (await (await single()).DELETE(json({ projectId }))).status
  it('removes the database, then the project', async () => {
    expect(await del('p1')).toBe(200)
    expect(removed).toEqual(['db-p1'])
    expect(ids('projects')).not.toContain('p1')
  })
  it('keeps the project when the database will not go', async () => {
    stuck['db-p1'] = 'quota exceeded'
    expect(await del('p1')).toBe(502)
    expect(ids('projects')).toContain('p1')
  })
  it("cannot touch someone else's project or database", async () => {
    await del('other')
    expect(removed).toEqual([])
    expect(ids('projects')).toContain('other')
  })
})

describe('Delete account', () => {
  const run = async () => (await (await account()).DELETE()).status
  it('removes my cloud databases before my records', async () => {
    tables.cloud_databases.push({ wyber_project_id: 'p2', user_id: 'teammate', gcp_instance_name: 'db-p2' })
    expect(await run()).toBe(200)
    expect(removed.sort()).toEqual(['db-p1', 'db-p2', 'db-team'])
    expect(ids('profiles')).toEqual(['them'])
    expect(authDeleted).toEqual(['me'])
  })
  it('keeps the whole account when a database will not go', async () => {
    stuck['db-team'] = 'quota exceeded'
    expect(await run()).toBe(502)
    expect(ids('profiles')).toEqual(['me', 'them'])
    expect(authDeleted).toEqual([])
  })
  it('keeps the account when the database records cannot be read', async () => {
    broken = ['select:cloud_databases']
    expect(await run()).toBe(502)
    expect(authDeleted).toEqual([])
  })
  it('Settings holds back anyone whose plan would go on being charged', () => {
    expect(hasPaidPlan({ plan: 'starter', subscription_status: 'active' })).toBe(true)
    expect(hasPaidPlan({ plan: 'pro', stripe_customer_id: 'cus_1' })).toBe(true)
    expect(hasPaidPlan({ plan: 'free', subscription_status: 'cancelled' })).toBe(false)
    expect(hasPaidPlan({ plan: 'free', stripe_customer_id: 'cus_1' })).toBe(false)
    expect(hasPaidPlan({ plan: 'free' })).toBe(false)
    expect(hasPaidPlan(null)).toBe(false)
  })
})

describe('Disconnect GitHub', () => {
  it('removes only my connection', async () => {
    expect((await (await github()).DELETE()).status).toBe(200)
    expect(ids('github_connections', 'user_id')).toEqual(['them'])
  })
  it('says so when it could not', async () => {
    broken = ['delete:github_connections']
    expect((await (await github()).DELETE()).status).toBe(500)
  })
})

describe('the Settings screen', () => {
  const screen = fs.readFileSync('src/app/settings/settings-client.tsx', 'utf8')
  it('uses the working buttons', () => {
    for (const part of ['<DisconnectGitHub ', '<DeleteAllProjects ', '<DeleteAccount ']) expect(screen).toContain(part)
  })
  it('has no button without something to do', () => {
    const dead = (screen.match(/<button\b(?:=>|[^>])*>/g) ?? []).filter(tag => !/onClick|type=.submit/.test(tag))
    expect(dead).toEqual([])
  })
})
