// Supabase connect and form forwarding (Sheets, Gmail, Slack, HubSpot) when the service answers well and when it does not.
// What the person is told must be plain words, never the service's own text or anything about a key, and nothing may wait forever.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { getApiKeys, getAuthConfig, listProjects, restoreProject, runSql, SupabaseApiError, supabaseMessage } from '../supabase-management'
import { handleFormEntry, type Ctx } from '../app-connect/handler'
import type { Choices, Job } from '../app-connect/destinations'

const TOKEN = 'SBTOKENVALUE-abcdef123456'
const BODY = 'UPSTREAMSECRETBODY: internal detail that is not for the customer'
const reply = (status: number, body: unknown = {}) => () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })

const CALLS: Array<[string, () => Promise<unknown>]> = [
  ['list projects', () => listProjects(TOKEN)],
  ['read api keys', () => getApiKeys(TOKEN, 'abcdefghijklmnopqrst')],
  ['run SQL', () => runSql(TOKEN, 'abcdefghijklmnopqrst', 'select 1')],
  ['read sign-in settings', () => getAuthConfig(TOKEN, 'abcdefghijklmnopqrst')],
  ['restore a paused project', () => restoreProject(TOKEN, 'abcdefghijklmnopqrst')],
]

const ANSWERS: Array<{ name: string; answer: () => Response; says?: RegExp }> = [
  { name: 'Supabase refuses the connection (401)', answer: reply(401, BODY), says: /Connect with Supabase again/ },
  { name: 'Supabase refuses the connection (403)', answer: reply(403, BODY), says: /Connect with Supabase again/ },
  { name: 'the project is gone (404)', answer: reply(404, BODY), says: /could not find that project/ },
  { name: 'Supabase is busy (429)', answer: reply(429, BODY), says: /busy/ },
  { name: 'Supabase is down (500)', answer: reply(500, BODY), says: /not answering/ },
  { name: 'Supabase is down (503, a web page)', answer: reply(503, '<html>' + BODY + '</html>'), says: /not answering/ },
  { name: 'Supabase cannot be reached', answer: () => { throw new TypeError('fetch failed ' + TOKEN) }, says: /not answering/ },
]

afterEach(() => { vi.unstubAllGlobals() })

describe('Supabase, when it does not answer well', () => {
  for (const a of ANSWERS) {
    it.each(CALLS)(`%s: ${a.name}`, async (_n, call) => {
      vi.stubGlobal('fetch', async () => a.answer())
      const err = await call().then(() => null, e => e)
      expect(err).toBeInstanceOf(SupabaseApiError)
      const said = supabaseMessage(err)
      expect(said).toMatch(a.says!)
      // The person sees plain words: no upstream text, no key, no token.
      expect(said).not.toContain('UPSTREAMSECRET')
      expect(said).not.toContain(TOKEN)
      // The detail stays in our logs, without the token.
      expect((err as Error).message).not.toContain(TOKEN)
    })
  }

  it.each(CALLS)('%s: gives up on a Supabase that never answers (a time limit is on every call)', async (_n, call) => {
    let seen: unknown
    vi.stubGlobal('fetch', async (_u: unknown, init?: RequestInit) => { seen = init?.signal; return new Response('{}', { status: 200 }) })
    await call().catch(() => {})
    expect(seen).toBeInstanceOf(AbortSignal)
  })

  it('works when Supabase answers well', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify([{ id: 'p1' }]), { status: 200 }))
    expect(await listProjects(TOKEN)).toEqual([{ id: 'p1' }])
  })

  it('treats anything that is not one of those as a refusal it can say plainly', () => {
    expect(supabaseMessage(new Error('weird'))).toMatch(/did not accept that request/)
    expect(supabaseMessage(new SupabaseApiError('x', 422))).toMatch(/did not accept that request/)
  })
})

describe('forwarding a form entry when the destination misbehaves', () => {
  const PID = '11111111-1111-4111-8111-111111111111'
  const make = (run: Ctx['run'], told: string[], timeoutMs?: number): Ctx => ({
    ip: '9.9.9.9', timeoutMs,
    store: { project: async id => ({ id, user_id: 'OWNER', name: 'Sweet Crumb', is_public: true, published_url: 'https://x.test' }), choices: async () => ({ googlesheets: { on: true, sheetId: 'x'.repeat(30) }, slack: { on: true, channel: 'orders' }, hubspot: { on: true }, gmail: { on: true } } as Choices), ownerEmail: async () => 'owner@example.com' },
    allow: async () => true, run, broken: async (_o, _p, id, why) => { told.push(`${id}: ${why}`) },
  })
  const send = (ctx: Ctx) => handleFormEntry({ projectId: PID, fields: { email: 'a@b.co', message: 'hi' } }, ctx)

  it('gives up on a destination that never answers, tells the owner, and still answers the visitor', async () => {
    const told: string[] = []
    const ran: Job[] = []
    const run: Ctx['run'] = async (_o, job) => { if (job.action.startsWith('GOOGLESHEETS')) return new Promise<void>(() => {}); ran.push(job) }
    const t0 = Date.now()
    const out = await send(make(run, told, 80))
    expect(out).toEqual({ status: 200, body: { ok: true } })
    expect(Date.now() - t0).toBeLessThan(2000)
    expect(told).toHaveLength(1)
    expect(told[0]).toContain('googlesheets')
    expect(told[0]).toContain('took too long')
    // The other destination was not held up by it.
    expect(ran).toHaveLength(3)
  })

  it('tells the owner about every destination that refuses, whatever way it refuses', async () => {
    for (const why of ['connected account expired', '401 Unauthorized', 'rate limit exceeded', 'The service refused it.', 'socket hang up']) {
      const told: string[] = []
      const out = await send(make(async () => { throw new Error(why) }, told))
      expect(out.status).toBe(200)
      expect(told).toHaveLength(4)
      expect(told.every(t => t.includes(why))).toBe(true)
    }
  })

  it('tells nobody when everything works', async () => {
    const told: string[] = []
    expect((await send(make(async () => {}, told))).status).toBe(200)
    expect(told).toEqual([])
  })
})
