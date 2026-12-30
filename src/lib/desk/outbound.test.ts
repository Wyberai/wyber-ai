import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fill, playFor, PLAYS, PLAY, readSteps, stepContent, varsFor } from './plays'
import { startPlay, followUp, syncReplies, syncOptOuts, stopEmails } from './outbound'
import { fromRow, readBrief } from './research'
import { OUTCOMES, type DeskLead, type DeskUser } from './rules'
import { STAGES } from '@/lib/crm/stages'

type Row = Record<string, unknown>
let db: Record<string, Row[]> = {}
const admin = {
  from(table: string) {
    const rows = () => (db[table] ??= [])
    const filters: ((r: Row) => boolean)[] = []
    let op = 'select'; let payload: Row = {}
    const run = () => {
      if (op === 'insert') { rows().push({ id: rows().length + 1, created_at: new Date().toISOString(), ...payload }); return [payload] }
      if (op === 'upsert') { const hit = rows().find(r => r.key === payload.key); if (hit) Object.assign(hit, payload); else rows().push({ ...payload }); return [payload] }
      const found = rows().filter(r => filters.every(f => f(r)))
      if (op === 'update') found.forEach(r => Object.assign(r, payload))
      return found
    }
    const q: Record<string, unknown> = {
      select: () => q, limit: () => q, order: () => q, gte: () => q,
      eq: (c: string, v: unknown) => { filters.push(r => r[c] === v); return q },
      insert: (p: Row) => { op = 'insert'; payload = p; return q },
      update: (p: Row) => { op = 'update'; payload = p; return q },
      upsert: (p: Row) => { op = 'upsert'; payload = p; return q },
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (ok: (v: { data: Row[]; error: null }) => unknown) => ok({ data: run(), error: null }),
    }
    return q
  },
}

let calls: { method: string; path: string; body: Row | null }[] = []
let answers: Record<string, unknown> = {}
const user: DeskUser = { email: 'riya@example.com', name: 'Riya', role: 'sdr' }
const lead = (extra: Partial<DeskLead> = {}) => ({ id: 'L1', name: 'Omar Haddad', company: 'Gulfline', email: 'omar@gulfline.example', tags: [], notes: null, lost_reason: null, stage: 'contacted', next_action_at: null, ...extra }) as unknown as DeskLead
const posted = (path: RegExp) => calls.filter(c => c.method === 'POST' && path.test(c.path))

beforeEach(() => {
  db = { desk_plays: [], desk_sends: [], crm_activities: [], crm_contacts: [], desk_replies: [] }
  calls = []
  answers = { 'GET /mailboxes': { data: [{ id: 'm1', username: 'riya@getwyber.example', status: 'active', dailyLimit: 30, sentToday: 0 }] }, 'POST /verify': { status: 'valid' } }
  process.env.DESK_CONTINUUM_API_KEY = 'k'
  process.env.DESK_OUTBOUND_ENABLED = 'true'
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: { method: string; body?: string }) => {
    const path = url.replace(/^.*\/v1/, '')
    calls.push({ method: init.method, path, body: init.body ? JSON.parse(init.body) : null })
    const answer = answers[`${init.method} ${path}`] ?? (path === '/sequences' ? { id: 'seq1' } : path.endsWith('/contacts') ? { enrolled: 1 } : {})
    return { ok: true, status: 200, text: async () => JSON.stringify(answer) }
  }))
})
afterEach(() => { vi.unstubAllGlobals(); delete process.env.DESK_CONTINUUM_API_KEY; delete process.env.DESK_OUTBOUND_ENABLED })

describe('the plays', () => {
  it('has an email for every stage and every call outcome except "do not call"', () => {
    for (const s of STAGES) expect(PLAY.has(`stage_${s}`), s).toBe(true)
    for (const o of OUTCOMES) expect(PLAY.has(`outcome_${o}`), o).toBe(o !== 'do_not_call')
    for (const p of PLAYS) for (const s of p.steps) expect(readSteps([s]), p.key).not.toBeNull()
  })
  it('follows the stage move over the call, and never writes to "do not call"', () => {
    expect(playFor({ outcome: 'connected', newStage: 'meeting_booked' })).toBe('stage_meeting_booked')
    expect(playFor({ outcome: 'connected', newStage: 'contacted' })).toBe('outcome_connected')
    expect(playFor({ outcome: 'no_answer' })).toBe('outcome_no_answer')
    expect(playFor({ outcome: 'do_not_call', newStage: 'lost' })).toBeNull()
  })
  it('fills names, escapes words and always carries the opt-out', () => {
    const v = varsFor({ name: 'Omar Haddad', company: null }, 'Riya')
    expect(fill('Hi {{first_name}} at {{company}} {{unsubscribe_url}}', v)).toBe('Hi Omar at your company {{unsubscribe_url}}')
    const c = stepContent({ delay_days: 0, subject: 's', body: 'a <b>\n\nc' })
    expect(c.html_body).toContain('a &lt;b&gt;')
    expect(c.html_body).toContain('{{unsubscribe_url}}')
    expect(c.text_body).toContain('{{unsubscribe_url}}')
  })
})

describe('sending', () => {
  it('verifies, builds the sequence on the mailbox once, enrols and records it', async () => {
    const r = await startPlay(admin, lead(), 'outcome_no_answer', user)
    expect(r.ok).toBe(true)
    expect(posted(/^\/sequences$/)[0].body).toMatchObject({ mailbox_id: 'm1', from_email: 'riya@getwyber.example', stop_on_reply: true })
    expect(posted(/\/contacts$/)[0].body).toMatchObject({ emails: ['omar@gulfline.example'], force_move: true })
    expect(db.desk_sends).toHaveLength(1)
    await startPlay(admin, lead({ id: 'L2' }), 'outcome_no_answer', user)
    expect(posted(/^\/sequences$/)).toHaveLength(1)
  })

  it.each([
    ['sending is switched off', () => { delete process.env.DESK_OUTBOUND_ENABLED }, lead()],
    ['there is no mailbox', () => { answers['GET /mailboxes'] = { data: [] } }, lead()],
    ['the address is dead', () => { answers['POST /verify'] = { status: 'invalid' } }, lead()],
    ['they asked us to stop', () => {}, lead({ tags: ['do-not-contact'] })],
    ['there is no address', () => {}, lead({ email: null })],
    ['the play is off', () => { db.desk_plays.push({ key: 'outcome_no_answer', mode: 'off' }) }, lead()],
  ])('sends nothing when %s', async (_why, arrange, who) => {
    arrange()
    expect((await startPlay(admin, who, 'outcome_no_answer', user)).ok).toBe(false)
    expect(posted(/\/contacts$/)).toHaveLength(0)
    expect(db.desk_sends).toHaveLength(0)
  })

  it('only offers by default, and sends by itself when the team lead says so', async () => {
    expect(await followUp(admin, lead(), 'outcome_busy', user)).toMatchObject({ sent: false, note: 'Ready to send' })
    expect(calls).toHaveLength(0)
    db.desk_plays.push({ key: 'outcome_busy', mode: 'auto' })
    expect(await followUp(admin, lead(), 'outcome_busy', user)).toMatchObject({ sent: true })
  })

  it('stops the earlier follow-up when a new one starts', async () => {
    db.desk_sends.push({ id: 9, contact_id: 'L1', email: 'omar@gulfline.example', sequence_id: 'old', status: 'started' })
    await startPlay(admin, lead(), 'stage_replied', user)
    expect(calls.some(c => c.method === 'DELETE' && c.path.startsWith('/sequences/old/contacts/'))).toBe(true)
    expect(db.desk_sends[0].status).toBe('stopped')
  })
})

describe('sending again', () => {
  it('refuses a double press, then uses a fresh sequence for a later round', async () => {
    let n = 0
    answers['POST /sequences'] = { get id() { return 'seq' + ++n } }
    await startPlay(admin, lead(), 'outcome_no_answer', user)
    expect((await startPlay(admin, lead(), 'outcome_no_answer', user)).ok).toBe(false)
    await stopEmails(admin, 'L1')
    db.desk_sends[0].created_at = '2026-01-01T00:00:00Z'
    expect((await startPlay(admin, lead(), 'outcome_no_answer', user)).ok).toBe(true)
    expect(posted(/^\/sequences$/)).toHaveLength(2)
  })
  it('stops emailing someone who unsubscribed or bounced', async () => {
    db.crm_contacts.push({ ...lead() } as unknown as Row)
    answers['GET /suppressions?reason=unsubscribed&limit=100'] = { data: [{ email: 'omar@gulfline.example' }] }
    expect(await syncOptOuts(admin)).toBe(1)
    expect(await syncOptOuts(admin)).toBe(0)
    expect((await startPlay(admin, db.crm_contacts[0] as unknown as DeskLead, 'stage_replied', user)).ok).toBe(false)
  })
  it('keeps angle brackets out of merge values', () => {
    expect(varsFor({ name: '<img> Omar', company: '<b>X' }, 'Riya').company).toBe('bX')
  })
})

describe('replies', () => {
  const reply = (id: string, words: string) => ({ id, fromEmail: 'Omar@gulfline.example', subject: 'Re:', bodySnippet: words, receivedAt: '2026-12-29T08:00:00Z' })
  it('moves the lead on once, and blocks them when they ask to stop', async () => {
    db.crm_contacts.push({ ...lead() } as unknown as Row)
    answers['GET /inbox?limit=100'] = { data: [reply('r1', 'Yes, call me Thursday')] }
    expect(await syncReplies(admin)).toEqual({ read: 1, matched: 1 })
    expect(await syncReplies(admin)).toEqual({ read: 1, matched: 0 })
    expect(db.crm_contacts[0]).toMatchObject({ stage: 'replied', next_action: 'Answer their reply' })
    answers['GET /inbox?limit=100'] = { data: [reply('r2', 'Please unsubscribe me')] }
    await syncReplies(admin)
    expect(db.crm_contacts[0].tags).toContain('do-not-contact')
    expect(posted(/^\/suppressions$/)).toHaveLength(1)
  })
})

describe('replies that are not a person saying something new', () => {
  const one = (id: string, subject: string, bodySnippet: string) => ({ data: [{ id, fromEmail: 'omar@gulfline.example', subject, bodySnippet, receivedAt: new Date().toISOString() }] })
  it('leaves everything alone for an out-of-office', async () => {
    db.crm_contacts.push({ ...lead() } as unknown as Row)
    answers['GET /inbox?limit=100'] = one('a1', 'Automatic reply: hello', 'I am away until Monday')
    await syncReplies(admin)
    expect(db.crm_contacts[0].stage).toBe('contacted')
  })
  it('does not opt someone out for quoting our own footer', async () => {
    db.crm_contacts.push({ ...lead() } as unknown as Row)
    answers['GET /inbox?limit=100'] = one('q1', 'Re: Following our call', 'Yes, call me.\n\nOn Tue, Riya wrote:\n> Unsubscribe: https://x.example/u')
    await syncReplies(admin)
    expect(db.crm_contacts[0].tags).toEqual([])
    expect(db.crm_contacts[0].stage).toBe('replied')
  })
})

describe('research', () => {
  it('reads people and place listings alike', () => {
    expect(fromRow({ first_name: 'Asha', last_name: 'Verma', title: 'Founder', organization: { name: 'Northwind', website_url: 'https://n.example' }, email: 'a@n.example' }, 'apollo')).toMatchObject({ name: 'Asha Verma', company: 'Northwind', title: 'Founder', website: 'https://n.example' })
    expect(fromRow({ title: 'Kite Logistics', phone: '+971 50 000 0000', website: 'kite.example', categoryName: 'Freight' }, 'apify')).toMatchObject({ name: 'Kite Logistics', company: 'Kite Logistics', title: null, notes: 'Freight' })
  })
  it('keeps links and merge marks out of the opening line', () => {
    expect(readBrief('```json\n{"summary":"Freight firm","ideas":["a","b","c","d"],"icebreaker":"See https://x.y {{company}} now"}\n```')).toMatchObject({ ideas: ['a', 'b', 'c'], icebreaker: 'See company now' })
    expect(readBrief('no json')).toBeNull()
  })
})
