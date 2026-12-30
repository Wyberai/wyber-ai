import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

// A small in-memory database, so the access rules are tested by what actually comes back.
type Row = Record<string, unknown>
let db: Record<string, Row[]> = {}
let signedIn: { email: string; email_confirmed_at: string | null } | null = null
let nextId = 100

function from(table: string) {
  const rows = () => (db[table] ??= [])
  const filters: ((r: Row) => boolean)[] = []
  let op: 'select' | 'insert' | 'update' | 'upsert' = 'select'
  let payload: Row = {}
  const run = () => {
    if (op === 'insert') return (Array.isArray(payload) ? payload : [payload]).map((p: Row) => { const r = { id: table === 'crm_contacts' ? `99999999-9999-4999-8999-${String(nextId++).padStart(12, '0')}` : nextId++, tags: [], ...p }; rows().push(r); return r })
    if (op === 'upsert') { const k = table === 'desk_plays' ? 'key' : 'email'; const hit = rows().find(r => r[k] === payload[k]); if (hit) Object.assign(hit, payload); else rows().push({ ...payload }); return [payload] }
    const found = rows().filter(r => filters.every(f => f(r)))
    if (op === 'update') found.forEach(r => Object.assign(r, payload))
    return found
  }
  const q: Record<string, unknown> = {
    select: () => q, order: () => q, limit: () => q, range: () => q,
    eq: (c: string, v: unknown) => { filters.push(r => r[c] === v); return q },
    in: (c: string, v: unknown[]) => { filters.push(r => v.includes(r[c])); return q },
    insert: (p: Row) => { op = 'insert'; payload = p; return q },
    update: (p: Row) => { op = 'update'; payload = p; return q },
    upsert: (p: Row) => { op = 'upsert'; payload = p; return q },
    maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
    single: async () => ({ data: run()[0] ?? null, error: null }),
    then: (ok: (v: { data: Row[]; error: null }) => unknown) => ok({ data: run(), error: null }),
  }
  return q
}

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: {
    getUser: async () => ({ data: { user: signedIn ? { ...signedIn, app_metadata: { providers: ['google'] } } : null } }),
    getClaims: async () => ({ data: { claims: { amr: [{ method: 'oauth' }] } } }),
  } }),
  createAdminClient: () => ({ from }),
}))

import { POST as addLead } from './leads/route'
import { PATCH } from './leads/[id]/route'
import { POST as log } from './leads/[id]/log/route'
import { POST as team } from './team/route'
import { POST as assign } from './assign/route'
import { POST as upload } from './import/route'
import { POST as move } from './leads/[id]/stage/route'
import { getDesk, loadLeads } from '@/lib/desk/server'

const MINE = '11111111-1111-4111-8111-111111111111'
const THEIRS = '22222222-2222-4222-8222-222222222222'
const lead = (id: string, owner: string, extra: Row = {}): Row => ({ id, name: 'Asha', email: null, phone: '+919800000000', phone_norm: '9800000000', stage: 'new', tags: [], notes: null, lost_reason: null, owner_email: owner, ...extra })
const as = (email: string | null, confirmed = true) => { signedIn = email ? { email, email_confirmed_at: confirmed ? '2026-01-01' : null } : null }
const req = (body: unknown) => new NextRequest('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const at = (id: string) => ({ params: Promise.resolve({ id }) })
const call = (body: Row, id = MINE) => log(req(body), at(id))
const stored = (id: string) => db.crm_contacts.find(r => r.id === id)!

beforeEach(() => {
  process.env.ADMIN_EMAILS = 'boss@example.com'
  db = {
    sales_team: [
      { email: 'riya@example.com', name: 'Riya', role: 'sdr', active: true },
      { email: 'arjun@example.com', name: 'Arjun', role: 'sdr', active: true },
      { email: 'gone@example.com', name: 'Gone', role: 'sdr', active: false },
      { email: 'lead@example.com', name: 'Lea', role: 'lead', active: true },
    ],
    crm_contacts: [lead(MINE, 'riya@example.com'), lead(THEIRS, 'arjun@example.com', { phone_norm: '9811111111' })],
    crm_activities: [],
  }
  as('riya@example.com')
})

describe('who gets in', () => {
  it('refuses strangers, switched-off members, unconfirmed addresses and signed-out visitors everywhere', async () => {
    for (const [email, confirmed] of [['stranger@example.com', true], ['gone@example.com', true], ['riya@example.com', false], [null, true]] as const) {
      as(email, confirmed)
      const rs = await Promise.all([addLead(req({ name: 'x', phone: '+919822222222' })), PATCH(req({ name: 'y' }), at(MINE)), call({ outcome: 'busy' }), team(req({ name: 'n', email: 'n@example.com' })), assign(req({ ids: [MINE], owner: '' }))])
      expect(rs.map(r => r.status), String(email)).toEqual([401, 401, 401, 401, 401])
    }
    expect(db.crm_activities).toHaveLength(0)
    expect(stored(MINE).name).toBe('Asha')
  })

  it('shows an SDR only their own leads, and a team lead all of them', async () => {
    const riya = await getDesk()
    expect((await loadLeads(riya.admin!, riya.user!)).map(l => l.id)).toEqual([MINE])
    as('lead@example.com')
    const lea = await getDesk()
    expect((await loadLeads(lea.admin!, lea.user!)).map(l => l.id)).toEqual([MINE, THEIRS])
  })

  it('treats another SDR lead as not there', async () => {
    expect((await PATCH(req({ name: 'Taken' }), at(THEIRS))).status).toBe(404)
    expect((await call({ outcome: 'busy' }, THEIRS)).status).toBe(404)
    expect(stored(THEIRS).name).toBe('Asha')
    expect(db.crm_activities).toHaveLength(0)
  })
})

describe('logging a call', () => {
  it('writes the history line under the caller and moves a new lead to contacted', async () => {
    const res = await call({ outcome: 'connected', note: 'Orders come on WhatsApp', duration_min: '6', next_action: 'Call back', next_action_at: '2026-12-31T10:00:00Z' })
    expect(res.status).toBe(200)
    expect(db.crm_activities[0]).toMatchObject({ contact_id: MINE, kind: 'call', outcome: 'connected', duration_min: 6, by: 'riya@example.com' })
    expect(stored(MINE)).toMatchObject({ stage: 'contacted', next_action: 'Call back', next_action_at: '2026-12-31T10:00:00.000Z' })
  })

  it('does not move the stage for an unanswered call', async () => {
    await call({ outcome: 'no_answer' })
    expect(stored(MINE).stage).toBe('new')
  })

  it('needs an outcome, a note when connected, and sensible minutes', async () => {
    for (const body of [{}, { outcome: 'maybe' }, { outcome: 'connected' }, { outcome: 'busy', duration_min: '9999' }, { outcome: 'busy', next_action_at: 'soon' }]) {
      expect((await call(body)).status, JSON.stringify(body)).toBe(400)
    }
    expect(db.crm_activities).toHaveLength(0)
  })

  it('keeps stages after the meeting for the team lead', async () => {
    expect((await call({ outcome: 'connected', note: 'x', stage: 'won' })).status).toBe(400)
    as('lead@example.com')
    expect((await call({ outcome: 'connected', note: 'x', stage: 'won' })).status).toBe(200)
    expect(stored(MINE).stage).toBe('won')
  })

  it('records "do not call" once and refuses every later call, but still takes a note', async () => {
    expect((await call({ outcome: 'do_not_call' })).status).toBe(200)
    expect(stored(MINE).tags).toEqual(['do-not-contact'])
    expect((await call({ outcome: 'connected', note: 'again' })).status).toBe(400)
    expect((await call({ kind: 'note', note: 'Told the team' })).status).toBe(200)
    expect(db.crm_activities.map(a => a.kind)).toEqual(['call', 'note'])
  })
})

describe('lead details', () => {
  it('saves what was learned and cannot change the owner or the value', async () => {
    expect((await PATCH(req({ need: 'Order app', budget_band: '$5k to $15k', owner_email: 'arjun@example.com', value_usd: 999 }), at(MINE))).status).toBe(200)
    expect(stored(MINE)).toMatchObject({ need: 'Order app', budget_band: '$5k to $15k', owner_email: 'riya@example.com' })
    expect(stored(MINE).value_usd).toBeUndefined()
    expect((await PATCH(req({ budget_band: 'lots' }), at(MINE))).status).toBe(400)
  })

  it('adds a lead to the person adding it, and refuses one already in the CRM', async () => {
    expect((await addLead(req({ name: 'Dev', phone: '+919833333333' }))).status).toBe(200)
    expect(db.crm_contacts.at(-1)).toMatchObject({ name: 'Dev', owner_email: 'riya@example.com', stage: 'new' })
    expect((await addLead(req({ name: 'Copy', phone: '098111 11111' }))).status).toBe(409)
    expect((await addLead(req({ name: 'No contact' }))).status).toBe(400)
  })
})

describe('team and assignment', () => {
  it('only an admin grants access; a team lead can assign but not add people', async () => {
    as('lead@example.com')
    expect((await team(req({ name: 'New', email: 'new@example.com' }))).status).toBe(401)
    expect((await assign(req({ ids: [MINE], owner: 'arjun@example.com' }))).status).toBe(200)
    expect(stored(MINE).owner_email).toBe('arjun@example.com')
    as('boss@example.com')
    expect((await team(req({ name: 'New', email: 'New@Example.com', role: 'sdr' }))).status).toBe(200)
    expect(db.sales_team.at(-1)).toMatchObject({ email: 'new@example.com', active: true })
  })

  it('an SDR cannot assign, and leads cannot go to someone switched off', async () => {
    expect((await assign(req({ ids: [THEIRS], owner: 'riya@example.com' }))).status).toBe(401)
    as('boss@example.com')
    expect((await assign(req({ ids: [MINE], owner: 'gone@example.com' }))).status).toBe(400)
  })
})

describe('uploading a list', () => {
  const csv = 'name,phone,email\nOne,+919844444444,\nTwo,,two@example.org\nCopy,09800000000,\nNobody,,\nThree,+919855555555,'
  it('is for team leads only', async () => {
    expect((await upload(req({ csv }))).status).toBe(401)
    expect(db.crm_contacts).toHaveLength(2)
  })
  it('checks without saving, then adds only new reachable people and shares them out', async () => {
    as('lead@example.com')
    const owners = ['riya@example.com', 'arjun@example.com']
    const dry = await (await upload(req({ csv, owners, dryRun: true }))).json()
    expect(dry).toMatchObject({ rows: 5, added: 3, alreadyThere: 1, noContact: 1, saved: false })
    expect(db.crm_contacts).toHaveLength(2)
    expect(await (await upload(req({ csv, owners, source: 'Expo list' }))).json()).toMatchObject({ added: 3, saved: true })
    expect(db.crm_contacts.slice(2).map(r => [r.name, r.owner_email, r.source])).toEqual([
      ['One', 'riya@example.com', 'expo-list'], ['Three', 'riya@example.com', 'expo-list'], ['Two', 'arjun@example.com', 'expo-list'],
    ])
    expect(stored(MINE).owner_email).toBe('riya@example.com')
  })
  it('refuses to share with someone switched off', async () => {
    as('lead@example.com')
    expect((await upload(req({ csv, owners: ['gone@example.com'] }))).status).toBe(400)
  })
})

describe('pipeline moves', () => {
  it('moves own leads, records it, and cannot touch another SDR lead', async () => {
    expect((await move(req({ stage: 'replied' }), at(MINE))).status).toBe(200)
    expect(stored(MINE).stage).toBe('replied')
    expect(db.crm_activities[0]).toMatchObject({ kind: 'system', by: 'riya@example.com' })
    expect((await move(req({ stage: 'replied' }), at(THEIRS))).status).toBe(404)
  })
})
