import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { FakeDb } from '@/test-utils/fake-db'
import { memberChangeRefusal } from '@/lib/orgs/guards'

// Teams: who may invite, change roles, remove people and delete projects, and that nobody can reach another team's people or projects by
// swapping an id. Checked signed in, as each role.

const world = vi.hoisted(() => ({ db: null as unknown as { from: (t: string) => unknown }, user: null as { id: string; email: string } | null }))
vi.mock('@/lib/supabase/server', () => {
  const client = () => ({ from: (t: string) => world.db.from(t), auth: { getUser: async () => ({ data: { user: world.user } }) } })
  return { createClient: async () => client(), createServiceClient: () => client(), createAdminClient: async () => client() }
})
vi.mock('@/lib/orgs/audit', () => ({ logAuditEvent: async () => {} }))
vi.mock('@/lib/email', () => ({ sendTeamInviteEmail: async () => {} }))
vi.mock('@/lib/after-answer', () => ({ afterAnswer: () => {} }))

const U = (id: string) => ({ id, email: `${id}@x.test` })
let db: FakeDb
const as = (id: string | null) => { world.user = id ? U(id) : null }
const req = (body?: unknown, method = 'POST') => new NextRequest('https://x.test/api/orgs', { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const roleOf = (userId: string, org = 'org1') => db.rows('organization_members').find(m => m.user_id === userId && m.org_id === org)?.role

beforeEach(() => {
  db = new FakeDb({
    organization_members: [
      { id: 'm-own', org_id: 'org1', user_id: 'owner', role: 'owner' },
      { id: 'm-adm', org_id: 'org1', user_id: 'admin', role: 'admin' },
      { id: 'm-mem', org_id: 'org1', user_id: 'member', role: 'member' },
      { id: 'm-vie', org_id: 'org1', user_id: 'viewer', role: 'viewer' },
      { id: 'm-other', org_id: 'org2', user_id: 'outsider', role: 'owner' },
    ],
    profiles: [{ id: 'newbie', email: 'newbie@x.test' }, { id: 'owner', email: 'owner@x.test' }, { id: 'admin', email: 'admin@x.test' }],
    organizations: [{ id: 'org1', name: 'One' }, { id: 'org2', name: 'Two' }],
    projects: [{ id: 'proj1', org_id: 'org1', name: 'A' }, { id: 'proj2', org_id: 'org2', name: 'B' }],
  })
  world.db = db; world.user = null
})

const member = (orgId: string, memberId: string) => ({ params: Promise.resolve({ orgId, memberId }) })
const org = (orgId: string) => ({ params: Promise.resolve({ orgId }) })
const proj = (orgId: string, projectId: string) => ({ params: Promise.resolve({ orgId, projectId }) })

describe('the rules', () => {
  it('lets only an owner touch an owner, or make one, and keeps at least one', () => {
    expect(memberChangeRefusal({ actor: 'admin', target: 'owner', newRole: 'member', owners: 2 })?.status).toBe(403)
    expect(memberChangeRefusal({ actor: 'admin', target: 'member', newRole: 'owner', owners: 1 })?.status).toBe(403)
    expect(memberChangeRefusal({ actor: 'owner', target: 'owner', newRole: 'member', owners: 1 })?.status).toBe(409)
    expect(memberChangeRefusal({ actor: 'owner', target: 'owner', newRole: null, owners: 1 })?.status).toBe(409)
    expect(memberChangeRefusal({ actor: 'owner', target: 'owner', newRole: 'admin', owners: 2 })).toBeNull()
    expect(memberChangeRefusal({ actor: 'admin', target: 'member', newRole: 'viewer', owners: 1 })).toBeNull()
  })
})

describe('changing roles and removing people', () => {
  it('an admin cannot make themselves an owner', async () => {
    const { PATCH } = await import('./[orgId]/members/[memberId]/route')
    as('admin')
    const res = await PATCH(req({ role: 'owner' }, 'PATCH'), member('org1', 'm-adm'))
    expect(res.status).toBe(403)
    expect(roleOf('admin')).toBe('admin')
  })
  it('an admin cannot demote or remove the owner', async () => {
    const { PATCH, DELETE } = await import('./[orgId]/members/[memberId]/route')
    as('admin')
    expect((await PATCH(req({ role: 'viewer' }, 'PATCH'), member('org1', 'm-own'))).status).toBe(403)
    expect((await DELETE(req(undefined, 'DELETE'), member('org1', 'm-own'))).status).toBe(403)
    expect(roleOf('owner')).toBe('owner')
  })
  it('an admin cannot demote the owner by inviting them again as something lower', async () => {
    const { POST } = await import('./[orgId]/members/route')
    as('admin')
    const res = await POST(req({ email: 'owner@x.test', role: 'viewer' }), org('org1'))
    expect(res.status).toBe(403)
    expect(roleOf('owner')).toBe('owner')
  })
  it('an owner can make another owner, and cannot leave the team with none', async () => {
    const { PATCH } = await import('./[orgId]/members/[memberId]/route')
    as('owner')
    expect((await PATCH(req({ role: 'owner' }, 'PATCH'), member('org1', 'm-adm'))).status).toBe(200)
    expect(roleOf('admin')).toBe('owner')
    // two owners now: the first can step down, and then the last one cannot
    expect((await PATCH(req({ role: 'admin' }, 'PATCH'), member('org1', 'm-own'))).status).toBe(200)
    as('admin')
    expect((await PATCH(req({ role: 'member' }, 'PATCH'), member('org1', 'm-adm'))).status).toBe(409)
    expect(roleOf('admin')).toBe('owner')
  })
  it('an admin can still manage ordinary members', async () => {
    const { PATCH, DELETE } = await import('./[orgId]/members/[memberId]/route')
    as('admin')
    expect((await PATCH(req({ role: 'viewer' }, 'PATCH'), member('org1', 'm-mem'))).status).toBe(200)
    expect((await DELETE(req(undefined, 'DELETE'), member('org1', 'm-vie'))).status).toBe(200)
    expect(roleOf('viewer')).toBeUndefined()
  })
  it('a member and a viewer cannot invite, change roles or remove anyone', async () => {
    const list = await import('./[orgId]/members/route'); const one = await import('./[orgId]/members/[memberId]/route')
    for (const who of ['member', 'viewer']) {
      as(who)
      expect((await list.POST(req({ email: 'newbie@x.test' }), org('org1'))).status).toBe(403)
      expect((await one.PATCH(req({ role: 'admin' }, 'PATCH'), member('org1', 'm-vie'))).status).toBe(403)
      expect((await one.DELETE(req(undefined, 'DELETE'), member('org1', 'm-mem'))).status).toBe(403)
    }
    expect(db.writes()).toEqual([])
  })
  it('cannot reach another team\'s member by swapping the id', async () => {
    const { PATCH, DELETE } = await import('./[orgId]/members/[memberId]/route')
    as('owner')
    expect((await PATCH(req({ role: 'viewer' }, 'PATCH'), member('org1', 'm-other'))).status).toBe(404)
    expect((await DELETE(req(undefined, 'DELETE'), member('org1', 'm-other'))).status).toBe(404)
    expect(roleOf('outsider', 'org2')).toBe('owner')
  })
})

describe('seeing a team', () => {
  it('shows nothing of a team to someone who is not in it', async () => {
    const members = await import('./[orgId]/members/route'); const projects = await import('./[orgId]/projects/route'); const one = await import('./[orgId]/route')
    as('outsider')
    expect((await members.GET(req(undefined, 'GET'), org('org1'))).status).toBe(404)
    expect((await projects.GET(req(undefined, 'GET'), org('org1'))).status).toBe(404)
    expect((await one.GET(req(undefined, 'GET'), org('org1'))).status).toBe(404)
    as(null)
    expect((await members.GET(req(undefined, 'GET'), org('org1'))).status).toBe(401)
  })
  it('only an owner or admin can change team settings', async () => {
    const { PATCH } = await import('./[orgId]/route')
    as('member')
    expect((await PATCH(req({ name: 'Hijacked' }, 'PATCH'), org('org1'))).status).toBe(403)
    expect(db.rows('organizations')[0].name).toBe('One')
  })
})

describe('team projects', () => {
  it('a member can rename a project but not delete it; an admin can delete', async () => {
    const { PATCH, DELETE } = await import('./[orgId]/projects/[projectId]/route')
    as('member')
    expect((await PATCH(req({ name: 'Renamed' }, 'PATCH'), proj('org1', 'proj1'))).status).toBe(200)
    expect((await DELETE(req(undefined, 'DELETE'), proj('org1', 'proj1'))).status).toBe(403)
    as('admin')
    expect((await DELETE(req(undefined, 'DELETE'), proj('org1', 'proj1'))).status).toBe(200)
  })
  it('your team cannot change or delete another team\'s project by naming it', async () => {
    const { PATCH, DELETE } = await import('./[orgId]/projects/[projectId]/route')
    as('owner')
    await PATCH(req({ name: 'Stolen' }, 'PATCH'), proj('org1', 'proj2'))
    await DELETE(req(undefined, 'DELETE'), proj('org1', 'proj2'))
    expect(db.rows('projects').find(p => p.id === 'proj2')?.name).toBe('B')
  })
  it('a viewer cannot create a project', async () => {
    const { POST } = await import('./[orgId]/projects/route')
    as('viewer')
    expect((await POST(req({ name: 'New' }), org('org1'))).status).toBe(403)
  })
})
