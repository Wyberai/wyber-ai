import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createHmac } from 'crypto'
import { autoEnroll, completeStep, enroll, enrollByTrigger, enrollMany, loadSequences, loadTasks, runCadences, withSequenceCalls } from './cadence'
import { powerQueue, roomFor } from './power'
import { readScores } from './training'
import { callbackXml, joinXml } from './twilio'
import { readCadence, STARTERS, stopReason } from './cadence-rules'
import { accessToken, dialXml, fromTwilio } from './twilio'
import { spendReport } from './spend'
import type { DeskLead, DeskUser } from './rules'

type Row = Record<string, unknown>
let db: Record<string, Row[]> = {}
const admin = {
  from(table: string) {
    const rows = () => (db[table] ??= [])
    const filters: ((r: Row) => boolean)[] = []
    let op = 'select'; let payload: Row = {}
    const run = () => {
      if (op === 'insert') { rows().push({ id: `${table}-${rows().length + 1}`, ...payload }); return [payload] }
      if (op === 'upsert') { const hit = rows().find(r => r.key === payload.key); if (hit) Object.assign(hit, payload); else rows().push({ ...payload }); return [payload] }
      const found = rows().filter(r => filters.every(f => f(r)))
      if (op === 'update') found.forEach(r => Object.assign(r, payload))
      return found
    }
    const q: Record<string, unknown> = {
      select: () => q, limit: () => q, order: () => q, gte: () => q,
      eq: (c: string, v: unknown) => { filters.push(r => r[c] === v); return q },
      lte: (c: string, v: string) => { filters.push(r => String(r[c]) <= v); return q },
      in: (c: string, v: unknown[]) => { filters.push(r => v.includes(r[c])); return q },
      insert: (p: Row) => { op = 'insert'; payload = p; return q },
      update: (p: Row) => { op = 'update'; payload = p; return q },
      upsert: (p: Row) => { op = 'upsert'; payload = p; return q },
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (ok: (v: { data: Row[]; error: null }) => unknown) => ok({ data: run(), error: null }),
    }
    return q
  },
}

const user: DeskUser = { email: 'riya@example.com', name: 'Riya', role: 'sdr' }
const lead = (extra: Row = {}) => ({ id: 'L1', name: 'Omar Haddad', company: 'Gulfline', email: 'omar@gulfline.example', phone: '+1 415 555 0100', country: 'US', owner_email: user.email, tags: [], notes: null, lost_reason: null, stage: 'contacted', next_action_at: null, email_status: 'valid', ...extra }) as unknown as DeskLead
const steps = [{ day: 0, kind: 'email', subject: 'Hello {{first_name}}', body: 'Body' }, { day: 2, kind: 'call', subject: '', body: 'Ask' }, { day: 3, kind: 'whatsapp', subject: '', body: 'Hi {{first_name}}' }]
const day = (n: number) => new Date(Date.parse('2027-01-04T08:00:00Z') + n * 86_400_000)
let sent: string[] = []

beforeEach(() => {
  db = { desk_sequences: [{ id: 's1', name: 'Plan', trigger: 'outcome_no_answer', steps, active: true }], desk_enrollments: [], desk_plays: [], desk_sends: [], crm_activities: [], crm_contacts: [lead() as unknown as Row], sales_team: [{ email: user.email, name: 'Riya' }] }
  sent = []
  process.env.DESK_CONTINUUM_API_KEY = 'k'
  process.env.DESK_OUTBOUND_ENABLED = 'true'
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: { method: string }) => {
    const path = url.replace(/^.*\/v1/, '')
    if (init.method === 'POST' && path.endsWith('/contacts')) sent.push(path)
    const answer = path === '/mailboxes' ? { data: [{ id: 'm1', username: 'riya@getwyber.example', status: 'active', dailyLimit: 30, sentToday: 0 }] } : path === '/sequences' ? { id: 'cont1' } : path.endsWith('/contacts') ? { enrolled: 1 } : {}
    return { ok: true, status: 200, text: async () => JSON.stringify(answer) }
  }))
})
afterEach(() => { vi.unstubAllGlobals(); delete process.env.DESK_CONTINUUM_API_KEY; delete process.env.DESK_OUTBOUND_ENABLED })
const running = () => db.desk_enrollments.filter(e => e.status === 'active')

describe('sequences', () => {
  it('every ready-made one passes the same check a written one does', () => {
    for (const s of STARTERS) expect(readCadence(s.steps), s.name).not.toBeNull()
    expect(readCadence([{ day: 3, kind: 'call' }, { day: 1, kind: 'call' }])).toBeNull()
    expect(readCadence([{ day: 0, kind: 'email', subject: '', body: 'x' }])).toBeNull()
  })

  it('sends the email, waits on the call, then offers the WhatsApp message and finishes', async () => {
    await enroll(admin, lead(), (await loadSequences(admin))[0], user.email, day(0))
    expect(await runCadences(admin, day(0))).toMatchObject({ sent: 1 })
    expect(sent).toHaveLength(1)
    expect(running()[0].step).toBe(1)
    await runCadences(admin, day(2))
    expect(running()[0].step).toBe(1) // a person has to make the call
    expect((await loadTasks(admin, user, day(2)))[0]).toMatchObject({ kind: 'call', name: 'Omar Haddad' })
    expect(await completeStep(admin, 'L1', ['whatsapp', 'task'], day(2))).toBe(false)
    expect(await completeStep(admin, 'L1', ['call'], day(2))).toBe(true)
    expect((await loadTasks(admin, user, day(3)))[0]).toMatchObject({ kind: 'whatsapp', text: 'Hi Omar' })
    await completeStep(admin, 'L1', ['whatsapp'], day(3))
    expect(running()).toHaveLength(0)
  })

  it('does not restart on a second unanswered call, and stops when they reply or opt out', async () => {
    await enrollByTrigger(admin, lead(), 'outcome_no_answer', user.email, day(0))
    await enrollByTrigger(admin, lead(), 'outcome_no_answer', user.email, day(1))
    expect(db.desk_enrollments).toHaveLength(1)
    Object.assign(db.crm_contacts[0], { stage: 'replied' })
    expect(await runCadences(admin, day(1))).toMatchObject({ sent: 0, stopped: 1 })
    expect(sent).toHaveLength(0)
    expect(stopReason({ stage: 'contacted', tags: ['do-not-contact'] }, 'contacted')).toBeTruthy()
    expect(await enroll(admin, lead({ tags: ['do-not-contact'] }), (await loadSequences(admin))[0], user.email)).toBe(false)
  })

  it('does not start a finished plan again straight away', async () => {
    await enrollByTrigger(admin, lead(), 'outcome_no_answer', user.email, day(0))
    db.desk_enrollments[0].status = 'done'
    await enrollByTrigger(admin, lead(), 'outcome_no_answer', user.email, day(8))
    expect(db.desk_enrollments).toHaveLength(1)
  })

  it('keeps the step and says why when the email cannot go', async () => {
    delete process.env.DESK_OUTBOUND_ENABLED
    await enroll(admin, lead(), (await loadSequences(admin))[0], user.email, day(0))
    expect(await runCadences(admin, day(0))).toMatchObject({ sent: 0, waiting: 1 })
    expect(running()[0].step).toBe(0)
    expect(running()[0].note).toBeTruthy()
    expect(sent).toHaveLength(0)
  })
})

describe('browser calling', () => {
  beforeEach(() => Object.assign(process.env, { TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'tok', TWILIO_API_KEY_SID: 'SK1', TWILIO_API_KEY_SECRET: 'sec', TWILIO_TWIML_APP_SID: 'AP1', TWILIO_CALLER_ID: '+14155550199' }))

  it('accepts only what Twilio signed', () => {
    const url = 'https://wyberai.com/api/desk/voice/twiml'
    const good = createHmac('sha1', 'tok').update(`${url}CallSidCA1leadIdL1`).digest('base64')
    expect(fromTwilio(url, { leadId: 'L1', CallSid: 'CA1' }, good)).toBe(true)
    expect(fromTwilio(url, { leadId: 'L2', CallSid: 'CA1' }, good)).toBe(false)
    expect(fromTwilio(url, { leadId: 'L1', CallSid: 'CA1' }, null)).toBe(false)
  })

  it('gives a short-lived pass to place calls only, and records after telling them', () => {
    const body = JSON.parse(Buffer.from(accessToken('riya@example.com', 1000).split('.')[1], 'base64url').toString())
    expect(body).toMatchObject({ exp: 4600, sub: 'AC1', grants: { identity: 'riya@example.com', voice: { outgoing: { application_sid: 'AP1' } } } })
    expect(body.grants.voice.incoming).toBeUndefined()
    const x = dialXml('+14155550100', 'https://wyberai.com')
    expect(x).toContain('record="record-from-answer-dual"')
    expect(x).toContain('say=recorded')
  })
})

describe('spend against return', () => {
  it('counts the month\'s costs and calls against deals won in it', () => {
    const r = spendReport('2027-01',
      [{ id: 'a', month: '2027-01-01', label: 'Salary', amount_usd: 900 }, { id: 'b', month: '2026-12-01', label: 'Old', amount_usd: 500 }],
      [{ id: 'c', contact_id: 'L1', by: 'r', created_at: '2027-01-05T00:00:00Z', duration_s: 120, status: 'completed', recording_sid: 'RE1', cost_usd: 100 }],
      [{ owner_email: 'r', stage: 'won', value_usd: 5000, closed_at: '2027-01-20T00:00:00Z' }, { owner_email: 'r', stage: 'proposal', value_usd: 2000 }])
    expect(r).toMatchObject({ spend: 1000, revenue: 5000, pipeline: 2000, wins: 1, perWin: 1000, back: 5, minutes: 2 })
    expect(spendReport('2027-03', [], [], []).back).toBeNull()
  })
})

describe('new leads, many leads, and the queue', () => {
  it('picks up an owned lead at the trigger stage once, and leaves unowned ones', async () => {
    db.desk_sequences[0] = { id: 's1', name: 'Plan', trigger: 'stage_new', steps, active: true }
    db.crm_contacts = [lead({ id: 'a', stage: 'new' }), lead({ id: 'b', stage: 'new', owner_email: null })] as unknown as Row[]
    expect(await autoEnroll(admin, day(0))).toBe(1)
    db.desk_enrollments[0].status = 'done'
    expect(await autoEnroll(admin, day(1))).toBe(0)
  })
  it('adds many, leaving those already in a sequence and those who opted out', async () => {
    const seq = (await loadSequences(admin))[0]
    await enroll(admin, lead(), seq, user.email, day(0))
    expect(await enrollMany(admin, [lead(), lead({ id: 'L2' }), lead({ id: 'L3', tags: ['do-not-contact'] })], seq, user.email, day(0))).toEqual({ added: 1, skipped: 2 })
  })
  it('puts a due call step in the queue', () => {
    const [a, b] = withSequenceCalls([{ id: 'a', next_action_at: null }, { id: 'b', next_action_at: null }], [{ contactId: 'a', kind: 'call', due_at: '2027-01-01T00:00:00Z' }, { contactId: 'b', kind: 'task', due_at: '2027-01-01T00:00:00Z' }])
    expect(a.next_action_at).toBe('2027-01-01T00:00:00Z')
    expect(b.next_action_at).toBeNull()
  })
})

describe('power dialing, call-backs and scores', () => {
  const base = { stage: 'new' as const, next_action_at: null, tries: 0, today: 0, lastAt: null, lastOutcome: null, tags: [], notes: null, lost_reason: null, country: 'India', enquired_at: '2027-01-01T00:00:00Z', answered_at: null }
  it('rings only people who asked, in the chosen country, and skips those already tried', () => {
    const rows = [{ ...base, id: 'a', phone: '+919876543210' }, { ...base, id: 'b', phone: '+919876543211', enquired_at: null }, { ...base, id: 'c', phone: '+14155550100', country: 'US' }]
    expect(powerQueue(rows, 'plivo', new Date('2027-01-04T06:00:00Z')).map(l => l.id)).toEqual(['a'])
    expect(powerQueue(rows, 'plivo', new Date('2027-01-04T06:00:00Z'), ['a'])).toEqual([])
    expect(roomFor('Riya@Example.com')).toBe(roomFor('riya@example.com'))
    expect(roomFor('riya@example.com')).toMatch(/^desk-[0-9a-f]{20}$/)
  })
  it('tells the person before recording them, and takes a message when no SDR can be rung', () => {
    const x = joinXml('desk-abc', 'https://wyberai.com', 'id1')
    expect(x.indexOf('<Say>')).toBeLessThan(x.indexOf('<Recording'))
    expect(callbackXml(null, 'https://wyberai.com', 'id1')).toContain('<Record ')
    expect(callbackXml('+919876543210', 'https://wyberai.com', 'id1')).toContain('<Number>+919876543210</Number>')
  })
  it('takes a score only when every line is marked', () => {
    expect(readScores({ opening: 5, listening: 4, discovery: 3, objections: 2, next_step: 1 })).not.toBeNull()
    expect(readScores({ opening: 5 })).toBeNull()
    expect(readScores({ opening: 9, listening: 4, discovery: 3, objections: 2, next_step: 1 })).toBeNull()
  })
})
