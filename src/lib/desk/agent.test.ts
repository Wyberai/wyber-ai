import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'

const alert = vi.fn()
const notice = vi.fn(async () => ({}))
vi.mock('@/lib/email', () => ({ sendDeskEnquiryAlert: (...a: unknown[]) => alert(...a), sendDeskNotice: () => notice() }))

import { bookingLink, nudgeDue, plainDraft, readDraft, CAL_MEETING } from './agent-rules'
import { decide, draftDue, draftReply, meetingChanged, type DraftRow } from './agent'
import type { DeskLead, DeskUser } from './rules'

type Row = Record<string, unknown>
let db: Record<string, Row[]> = {}
const admin = {
  from(table: string) {
    const rows = () => (db[table] ??= [])
    const filters: ((r: Row) => boolean)[] = []
    let op = 'select'; let payload: Row = {}
    const run = () => {
      if (op === 'insert') { rows().push({ id: rows().length + 1, created_at: new Date().toISOString(), ...payload }); return [payload] }
      const found = rows().filter(r => filters.every(f => f(r)))
      if (op === 'update') found.forEach(r => Object.assign(r, payload))
      return found
    }
    const q: Record<string, unknown> = {
      select: () => q, limit: () => q, order: () => q, not: () => q,
      eq: (c: string, v: unknown) => { filters.push(r => r[c] === v); return q },
      in: (c: string, v: unknown[]) => { filters.push(r => v.includes(r[c])); return q },
      insert: (p: Row) => { op = 'insert'; payload = p; return q },
      update: (p: Row) => { op = 'update'; payload = p; return q },
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (ok: (v: { data: Row[]; error: null }) => unknown) => ok({ data: run(), error: null }),
    }
    return q
  },
}

const now = new Date('2026-12-30T10:00:00Z')
const days = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString()
const user: DeskUser = { email: 'riya@example.com', name: 'Riya', role: 'sdr' }
const lead = (more: Row = {}) => ({ id: 'L1', name: 'Omar Haddad', company: 'Gulfline', email: 'omar@gulfline.example', phone: '+971501234567', owner_email: 'riya@example.com', stage: 'replied', tags: [], notes: null, lost_reason: null, next_action: null, next_action_at: null, enquired_at: days(5), answered_at: days(5), ...more }) as unknown as DeskLead

let calls: { path: string; body: Row | null }[] = []
let answers: Record<string, unknown> = {}
beforeEach(() => {
  db = { desk_drafts: [], desk_sends: [], crm_activities: [], crm_contacts: [], sales_team: [{ email: 'riya@example.com', name: 'Riya' }] }
  calls = []
  answers = {}
  alert.mockReset().mockResolvedValue({})
  delete process.env.ANTHROPIC_API_KEY
  process.env.DESK_CONTINUUM_API_KEY = 'k'
  process.env.DESK_OUTBOUND_ENABLED = 'true'
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: { method: string; body?: string }) => {
    const path = url.replace(/^.*\/v1/, '')
    calls.push({ path, body: init.body ? JSON.parse(init.body) : null })
    const answer = answers[path] ?? (path === '/mailboxes' ? { data: [{ id: 'm1', username: 'riya@getwyber.example', status: 'active' }] }
      : path === '/verify' ? { status: 'valid' } : path === '/sequences' ? { id: 's1' } : path.endsWith('/contacts') ? { enrolled: 1 } : path.endsWith('/reply') ? { sent: true } : {})
    return { ok: true, status: 200, text: async () => JSON.stringify(answer) }
  }))
})
afterEach(() => { vi.unstubAllGlobals(); delete process.env.DESK_CONTINUUM_API_KEY; delete process.env.DESK_OUTBOUND_ENABLED })

const draft = (more: Row = {}) => {
  const row = { id: 1, contact_id: 'L1', kind: 'reply', status: 'pending', subject: 'Your message', body: 'Hi Omar', whatsapp: '', reply_id: null, ...more }
  db.desk_drafts.push(row)
  return row as unknown as DraftRow
}

describe('rules', () => {
  it('nudges after 1, 3 and 7 quiet days, then stops, and never a cold lead', () => {
    expect(nudgeDue(lead(), days(1), 0, now)).toBe(true)
    expect(nudgeDue(lead(), days(2), 1, now)).toBe(false)
    expect(nudgeDue(lead(), days(7), 2, now)).toBe(true)
    expect(nudgeDue(lead(), days(30), 3, now)).toBe(false)
    expect(nudgeDue(lead({ enquired_at: null }), days(9), 0, now)).toBe(false)
    expect(nudgeDue(lead({ tags: ['do-not-contact'] }), days(9), 0, now)).toBe(false)
    expect(nudgeDue(lead({ stage: 'proposal' }), days(9), 0, now)).toBe(false)
  })
  it('puts who they are into the booking link', () => {
    expect(bookingLink({ name: 'Omar Haddad', email: 'omar@gulfline.example' })).toContain('?name=Omar+Haddad&email=omar%40gulfline.example')
    expect(plainDraft('nudge', lead(), 'Riya').body).toContain('cal.com/wyberai')
  })
  it('strips foreign links and flags money in what a model wrote', () => {
    const d = readDraft(JSON.stringify({ subject: 'Re', email: 'See http://evil.example <b>now</b> {{booking_link}} it costs $4,000', whatsapp: 'hi' }), 'https://cal.com/x')!
    expect(d.body).not.toContain('evil')
    expect(d.body).not.toContain('<')
    expect(d.body).toContain('https://cal.com/x')
    expect(d.warning).toMatch(/money/)
    expect(readDraft('no json here', 'x')).toBeNull()
  })
})

describe('the agent', () => {
  it('drafts one answer per reply and drops the older one', async () => {
    await draftReply(admin, lead(), 'r1', 'Can we talk?')
    await draftReply(admin, lead(), 'r1', 'Can we talk?')
    await draftReply(admin, lead(), 'r2', 'Hello?')
    expect(db.desk_drafts.map(d => [d.dedupe, d.status])).toEqual([['reply:r1', 'dismissed'], ['reply:r2', 'pending']])
  })
  it('drafts a nudge once, and sends nothing', async () => {
    db.crm_contacts.push(lead() as unknown as Row)
    db.crm_activities.push({ contact_id: 'L1', kind: 'email', summary: 'Sent', created_at: days(2) })
    expect((await draftDue(admin, now)).nudges).toBe(1)
    expect((await draftDue(admin, now)).nudges).toBe(0)
    expect(calls).toHaveLength(0)
  })
  it('drafts a reminder and tells the SDR once, but leaves online bookings to Cal.com', async () => {
    const soon = new Date(now.getTime() + 3600_000).toISOString()
    db.crm_contacts.push(lead({ stage: 'meeting_booked', next_action_at: soon }) as unknown as Row)
    expect(await draftDue(admin, now)).toMatchObject({ reminders: 1, alerts: 1 })
    expect(await draftDue(admin, now)).toMatchObject({ reminders: 0, alerts: 0 })
    db.desk_drafts = []
    db.crm_contacts = [lead({ stage: 'meeting_booked', next_action_at: soon, next_action: CAL_MEETING }) as unknown as Row]
    expect(await draftDue(admin, now)).toMatchObject({ reminders: 0, alerts: 1 })
  })
  it('answers in the same thread, once', async () => {
    const d = draft({ reply_id: 'r9' })
    expect((await decide(admin, lead(), d, 'send', user, { body: 'Edited {{x}} <i>words</i>' })).ok).toBe(true)
    expect(calls.find(c => c.path === '/inbox/r9/reply')?.body).toEqual({ body: 'Edited x iwords/i' })
    expect((await decide(admin, lead(), d, 'send', user)).ok).toBe(false)
    expect(calls.filter(c => c.path === '/inbox/r9/reply')).toHaveLength(1)
  })
  it('sends a nudge as a one-off from the sales mailbox', async () => {
    expect((await decide(admin, lead(), draft({ kind: 'nudge' }), 'send', user)).ok).toBe(true)
    expect(calls.find(c => c.path === '/sequences')?.body).toMatchObject({ mailbox_id: 'm1', send_start_hour: 0 })
    expect(db.desk_sends).toHaveLength(1)
  })
  it.each([
    ['they asked us to stop', { tags: ['do-not-contact'] }],
    ['they unsubscribed', { email_status: 'unsubscribed' }],
    ['there is no address', { email: null }],
  ])('sends nothing when %s', async (_why, more) => {
    expect((await decide(admin, lead(more), draft(), 'send', user)).ok).toBe(false)
    expect(calls.filter(c => /reply|sequences/.test(c.path))).toHaveLength(0)
    expect(db.desk_drafts[0].status).toBe('pending')
  })
  it('keeps the draft when Continuum refuses it', async () => {
    answers['/inbox/r9/reply'] = { sent: false, error: 'SMTP refused' }
    expect(await decide(admin, lead(), draft({ reply_id: 'r9' }), 'send', user)).toEqual({ ok: false, error: 'SMTP refused' })
    expect(db.desk_drafts[0].status).toBe('pending')
  })
  it('moves the lead with its booking and drops a reminder for the old time', async () => {
    db.crm_contacts.push(lead() as unknown as Row)
    draft({ kind: 'reminder' })
    await meetingChanged(admin, 'Omar@Gulfline.example', '2027-01-02T09:00:00Z')
    expect(db.crm_contacts[0]).toMatchObject({ stage: 'meeting_booked', next_action: CAL_MEETING })
    expect(db.desk_drafts[0].status).toBe('dismissed')
    // Counted for the SDR, once.
    expect(db.crm_activities[0]).toMatchObject({ by: 'riya@example.com', summary: expect.stringContaining('→ Meeting booked') })
    expect(notice).toHaveBeenCalledTimes(1)
    await meetingChanged(admin, 'omar@gulfline.example', '2027-01-03T09:00:00Z')
    expect(notice).toHaveBeenCalledTimes(1)
  })
})
