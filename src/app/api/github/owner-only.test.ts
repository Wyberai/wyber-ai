import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import fs from 'node:fs'
import { makeFakeDb, type Tables } from '@/lib/agency/fake-db'
import { GITHUB_OWNER_ONLY_MESSAGE } from '@/lib/github-owner-only'

// People who can open a project but do not own it are told GitHub is the owner's, before anything asks them to connect.

let caller = 'OWNER'
let tables: Tables
const calls: string[] = []

vi.mock('@/lib/github/client', () => ({
  pushFilesToGitHub: async () => { calls.push('push'); return { sha: 'abc1234', url: 'https://github.test/c' } },
  listUserRepos: async () => { calls.push('list'); return [] },
  createRepo: async () => { calls.push('create'); return { full_name: 'o/r', default_branch: 'main' } },
  getPushableRepo: async () => { calls.push('link'); return null },
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: caller } } }) } }),
  createAdminClient: async () => makeFakeDb(tables),
}))

const world = (isPublic = false): Tables => ({
  projects: [{ id: 'p', user_id: 'OWNER', org_id: 'W', is_public: isPublic, github_repo: 'o/r', github_branch: 'main', name: 'n', project_type: 'app' }],
  organization_members: [{ org_id: 'W', user_id: 'MEMBER', role: 'member' }],
  project_collaborators: [
    { project_id: 'p', owner_id: 'OWNER', collaborator_id: 'EDITOR', role: 'editor', status: 'accepted' },
    { project_id: 'p', owner_id: 'OWNER', collaborator_id: 'VIEWER', role: 'viewer', status: 'accepted' },
  ],
  // only the owner has connected GitHub, so a teammate would otherwise be asked to connect
  github_connections: [{ user_id: 'OWNER', access_token: 't' }],
})

const get = async () => (await import('./route')).GET(new NextRequest('https://x.test/api/github?projectId=p'))
const push = async () => (await import('./route')).POST(new NextRequest('https://x.test/api/github', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'push', projectId: 'p', files: {} }),
}))

describe('GitHub on a shared project', () => {
  beforeEach(() => { caller = 'OWNER'; tables = world(); calls.length = 0 })

  it.each(['EDITOR', 'VIEWER', 'MEMBER'])('%s is told it is owner-only, not asked to connect', async who => {
    caller = who
    expect(await (await get()).json()).toMatchObject({ ownerOnly: true, message: GITHUB_OWNER_ONLY_MESSAGE })
    const res = await push()
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: GITHUB_OWNER_ONLY_MESSAGE, ownerOnly: true })
    expect(calls).toEqual([])
  })

  it('being connected to GitHub themselves changes nothing for a teammate', async () => {
    caller = 'EDITOR'
    tables.github_connections.push({ user_id: 'EDITOR', access_token: 'e' })
    expect((await push()).status).toBe(403)
    expect(calls).toEqual([])
  })

  it('a visitor to a public project gets the same explanation', async () => {
    caller = 'STRANGER'; tables = world(true)
    expect(await (await get()).json()).toMatchObject({ ownerOnly: true })
  })

  it('a stranger learns nothing about a private project', async () => {
    caller = 'STRANGER'
    expect(await (await get()).json()).toEqual({ connected: false, repos: null })
    expect((await push()).status).toBe(401)
    tables.github_connections.push({ user_id: 'STRANGER', access_token: 's' })
    expect((await push()).status).toBe(404)
    expect(calls).toEqual([])
  })

  it('the owner can still push', async () => {
    expect((await (await get()).json()).ownerOnly).toBeUndefined()
    const res = await push()
    expect(res.status).toBe(200)
    expect(calls).toEqual(['list', 'push'])
  })

  it('the panel shows the explanation, and the top-bar button opens the panel for it', () => {
    const panel = fs.readFileSync('src/components/github/GitHubPanel.tsx', 'utf8')
    expect(panel.indexOf('if (ownerOnlyMessage) return')).toBeGreaterThan(-1)
    expect(panel.indexOf('if (ownerOnlyMessage) return')).toBeLessThan(panel.indexOf('if (!connected) return'))
    expect(fs.readFileSync('src/components/editor/TopBar.tsx', 'utf8')).toContain('data.ownerOnly ||')
  })
})
