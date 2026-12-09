import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { NextRequest } from 'next/server'
import { makeFakeDb, type Tables } from '@/lib/agency/fake-db'
import { acceptInvite, checkInvite, inviteToken, invitePath, INVITE_DAYS } from './collaborator-invites'
import { canEditProject, projectRole } from './project-access'

const state = vi.hoisted(() => ({ db: null as any, user: null as any }))
// The session client answers "who is signed in" and, like row-level security, shows a teammate no project row to update.
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) }, from: () => makeFakeDb({}).from('projects') }),
  createAdminClient: async () => state.db,
}))
vi.mock('@supabase/supabase-js', () => ({ createClient: () => state.db }))

process.env.MCP_INTERNAL_SECRET = 'test-secret'

const NOW = Date.now()
const SENT = new Date(NOW - 86_400_000).toISOString()
const person = (id: string, email: string, confirmed = true) => ({ id, email, email_confirmed_at: confirmed ? SENT : null })
const asha = person('ASHA', 'asha@example.com')
const row = (id: string, email: string, over: Record<string, unknown> = {}) =>
  ({ id, project_id: 'p1', owner_id: 'OWNER', collaborator_email: email, collaborator_id: null, role: 'editor', status: 'pending', invited_at: SENT, ...over })

let tables: Tables
beforeEach(() => {
  tables = {
    projects: [{ id: 'p1', user_id: 'OWNER', name: 'Gym Log', org_id: null, files: {}, knowledge: 'k' }],
    organization_members: [],
    project_messages: [],
    project_collaborators: [
      row('inv', 'asha@example.com'),
      row('ed', 'ed@example.com', { collaborator_id: 'ED', status: 'accepted' }),
      row('view', 'vi@example.com', { collaborator_id: 'VI', status: 'accepted', role: 'viewer' }),
    ],
  }
  state.db = makeFakeDb(tables)
  state.user = null
})

describe('accepting an invite', () => {
  const token = () => inviteToken('inv', SENT)

  it('a pending invite grants nothing until accepted, then grants its role', async () => {
    expect(await canEditProject(state.db, 'ASHA', 'p1')).toBe(false)
    expect(await acceptInvite(state.db, asha, 'inv', token(), NOW)).toMatchObject({ ok: true, projectId: 'p1', accepted: true })
    expect(tables.project_collaborators[0]).toMatchObject({ status: 'accepted', collaborator_id: 'ASHA' })
    expect(await canEditProject(state.db, 'ASHA', 'p1')).toBe(true)
  })

  it('opening the link changes nothing', async () => {
    await checkInvite(state.db, asha, 'inv', token(), NOW)
    expect(tables.project_collaborators[0].status).toBe('pending')
  })

  it('accepting twice is harmless, and nobody else can take the accepted invite', async () => {
    await acceptInvite(state.db, asha, 'inv', token(), NOW)
    expect(await acceptInvite(state.db, asha, 'inv', token(), NOW)).toMatchObject({ ok: true, accepted: true })
    expect(await acceptInvite(state.db, person('OTHER', 'asha@example.com'), 'inv', token(), NOW)).toEqual({ ok: false, reason: 'invalid' })
  })

  it('needs the signed link', async () => {
    for (const bad of ['', 'x', token().replace(/.$/, c => (c === '0' ? '1' : '0')), inviteToken('ed', SENT)]) {
      expect(await acceptInvite(state.db, asha, 'inv', bad, NOW)).toEqual({ ok: false, reason: 'invalid' })
    }
  })

  it('needs the invited email address, confirmed', async () => {
    expect(await acceptInvite(state.db, person('M', 'mallory@example.com'), 'inv', token(), NOW)).toEqual({ ok: false, reason: 'wrong-account' })
    expect(await acceptInvite(state.db, person('ASHA', 'asha@example.com', false), 'inv', token(), NOW)).toEqual({ ok: false, reason: 'wrong-account' })
    expect(await acceptInvite(state.db, person('ASHA', 'Asha@Example.com'), 'inv', token(), NOW)).toMatchObject({ ok: true })
  })

  it(`expires after ${INVITE_DAYS} days, and sending again retires the older link`, async () => {
    expect(await acceptInvite(state.db, asha, 'inv', token(), NOW + INVITE_DAYS * 86_400_000)).toEqual({ ok: false, reason: 'expired' })
    tables.project_collaborators[0].invited_at = new Date(NOW).toISOString()
    expect(await acceptInvite(state.db, asha, 'inv', token(), NOW)).toEqual({ ok: false, reason: 'invalid' })
  })

  it('refuses a row the project owner did not create', async () => {
    tables.project_collaborators[0].owner_id = 'FORGE'
    expect(await acceptInvite(state.db, asha, 'inv', token(), NOW)).toEqual({ ok: false, reason: 'invalid' })
    expect((await projectRole(state.db, 'ASHA', 'p1')).role).toBe(null)
  })

  it('signs nothing without a server secret', async () => {
    const saved = [process.env.MCP_INTERNAL_SECRET, process.env.CRON_SECRET]
    delete process.env.MCP_INTERNAL_SECRET; delete process.env.CRON_SECRET
    expect(inviteToken('inv', SENT)).toBe('')
    expect(await checkInvite(state.db, asha, 'inv', '', NOW)).toEqual({ ok: false, reason: 'invalid' })
    process.env.MCP_INTERNAL_SECRET = saved[0]
    if (saved[1] !== undefined) process.env.CRON_SECRET = saved[1]
  })

  it('the Accept button posts to a route that redirects into the project', async () => {
    const { POST } = await import('@/app/api/invites/accept/route')
    const post = () => POST(new NextRequest('https://x.test/api/invites/accept', { method: 'POST', body: new URLSearchParams({ id: 'inv', token: token() }) }))
    expect((await post()).status).toBe(401)
    state.user = asha
    const res = await post()
    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toBe('https://x.test/project/p1')
    expect(invitePath('inv', SENT)).toBe(`/invite/inv/${token()}`)
  })
})

describe('what each person can do in the editor routes', () => {
  const who = { pending: asha, editor: person('ED', 'ed@example.com'), viewer: person('VI', 'vi@example.com'), stranger: person('S', 's@example.com') }
  const json = (url: string, method: string, body?: unknown) => new NextRequest(url, { method, ...(body ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}) })

  it.each([['pending', false, false], ['editor', true, true], ['viewer', true, false], ['stranger', false, false]] as const)(
    '%s: read %s, write %s', async (name, canRead, canWrite) => {
      state.user = who[name]
      const projects = await import('@/app/api/projects/route')
      const knowledge = await import('@/app/api/projects/knowledge/route')
      const messages = await import('@/app/api/projects/messages/route')
      const base = 'https://x.test/api/projects'

      expect((await knowledge.GET(json(`${base}/knowledge?projectId=p1`, 'GET'))).status).toBe(canRead ? 200 : 401)
      expect((await messages.GET(json(`${base}/messages?projectId=p1`, 'GET'))).status).toBe(canRead ? 200 : 401)
      expect((await knowledge.POST(json(`${base}/knowledge`, 'POST', { projectId: 'p1', knowledge: 'new' }))).status).toBe(canWrite ? 200 : 401)
      expect((await messages.POST(json(`${base}/messages`, 'POST', { projectId: 'p1', role: 'user', content: 'hi' }))).status).toBe(canWrite ? 200 : 401)
      // Only the access answer matters here (the stand-in database has no .or(), so an allowed call stops later).
      expect((await messages.PATCH(json(`${base}/messages`, 'PATCH', { projectId: 'p1', messageId: 'none' }))).status === 401).toBe(!canWrite)

      const save = await projects.PATCH(json(base, 'PATCH', { projectId: 'p1', files: { 'App.tsx': { content: 'x' } } }))
      expect(save.status).toBe(canWrite ? 200 : 404)
      expect(Object.keys(tables.projects[0].files as object)).toHaveLength(canWrite ? 1 : 0)
    })
})

describe('wiring', () => {
  const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8')

  it('the editor page admits accepted teammates only, and tells a viewer', () => {
    const src = read('src/app/project/[id]/page.tsx')
    expect(src).toContain("role === 'collab-editor' || role === 'collab-viewer'")
    expect(src).toContain('!orgRole && !collabRole')
    expect(src).toContain("collabRole === 'collab-viewer'")
  })

  it('the invite email carries the signed link, and re-sending does not remove accepted access', () => {
    const src = read('src/app/api/projects/[id]/collaborators/route.ts')
    expect(src).toContain('invitePath(saved.id, saved.invited_at)')
    expect(src).toContain("existing?.status === 'accepted'")
  })

  it('the migration stops signed-in users writing the table', () => {
    const sql = read('supabase/migrations/20261129000000_collaborator_write_lockdown.sql')
    expect(sql).toContain('revoke insert, update, delete on project_collaborators from anon, authenticated;')
    expect(sql).toContain('drop policy if exists "Collaborator can accept/decline"')
    expect(sql).toContain('pc.owner_id = projects.user_id')
  })
})
