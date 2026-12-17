import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { readFileSync } from 'node:fs'

const REF = 'abcdefghijklmnopqrst'
const world = { user: { id: 'u1' } as { id: string } | null, role: 'owner' as string | null, ref: REF as string | null, token: 'tok' as string | null }
const sql: string[] = []
let rows: unknown = []
const kit = { setSecrets: vi.fn(), deploy: vi.fn() }

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: world.user } }) } }), createAdminClient: async () => ({}) }))
vi.mock('@/lib/project-access', () => ({ projectRole: async () => ({ exists: world.role !== null, role: world.role }) }))
vi.mock('@/lib/rls-scan-project', () => ({ getAnonConnector: async () => (world.ref ? { ref: world.ref, url: `https://${world.ref}.supabase.co`, anonKey: 'k' } : null), getMgmtToken: async () => world.token }))
vi.mock('@/lib/supabase-management', () => ({
  runSql: async (_t: string, _r: string, q: string) => { sql.push(q); return typeof rows === 'function' ? (rows as (q: string) => unknown)(q) : rows },
  setProjectSecrets: (...a: unknown[]) => kit.setSecrets(...a),
  deployEdgeFunction: (...a: unknown[]) => kit.deploy(...a),
}))

import { GET, POST } from './route'

const secrets = { RAZORPAY_KEY_ID: 'rzp_test_abc', RAZORPAY_KEY_SECRET: 'very-private-value', RAZORPAY_WEBHOOK_SECRET: 'also-private-value' }
const get = async () => { const r = await GET(new NextRequest('https://x.test/api/connectors/supabase/booking-backend?projectId=p1')); return { status: r.status, body: await r.json() } }
let caller = 0
const post = async (body: Record<string, unknown>) => {
  const r = await POST(new NextRequest('https://x.test/api/connectors/supabase/booking-backend', { method: 'POST', body: JSON.stringify({ projectId: 'p1', ref: REF, ...body }) }))
  return { status: r.status, body: await r.json() }
}

const env = { flag: process.env.BOOKING_BACKEND_SETUP, url: process.env.NEXT_PUBLIC_SUPABASE_URL }
beforeEach(() => {
  process.env.BOOKING_BACKEND_SETUP = 'on'
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://platformplatformplat.supabase.co'
  // A new account each time, so the try limit never carries between tests.
  Object.assign(world, { user: { id: 'u' + ++caller }, role: 'owner', ref: REF, token: 'tok' })
  sql.length = 0; rows = []; kit.setSecrets.mockReset(); kit.deploy.mockReset()
})
afterEach(() => { process.env.BOOKING_BACKEND_SETUP = env.flag; process.env.NEXT_PUBLIC_SUPABASE_URL = env.url; if (env.flag === undefined) delete process.env.BOOKING_BACKEND_SETUP })

const untouched = () => { expect(sql).toEqual([]); expect(kit.setSecrets).not.toHaveBeenCalled(); expect(kit.deploy).not.toHaveBeenCalled() }

describe('booking backend setup', () => {
  it('does nothing at all unless the trial is switched on', async () => {
    delete process.env.BOOKING_BACKEND_SETUP
    expect((await get()).body).toEqual({ state: 'off' })
    expect((await post({ action: 'install', secrets })).body).toEqual({ state: 'off' })
    untouched()
  })

  it.each([
    ['a stranger', { user: null }, 401],
    ['someone with no access', { role: null }, 404],
    ['a collaborator who is not the owner', { role: 'collab-editor' }, 404],
    ['WyberAi’s own database', { ref: 'platformplatformplat' }, 403],
  ] as const)('refuses %s and changes nothing', async (_who, change, status) => {
    Object.assign(world, change)
    expect((await post({ action: 'install', secrets, ref: world.ref })).status).toBe(status)
    untouched()
  })

  it('says when only a public key was connected', async () => {
    world.token = null
    expect((await get()).body).toEqual({ state: 'no-setup-access', ref: REF })
    untouched()
  })

  it('changes nothing when the connected project is not the one the screen showed', async () => {
    expect((await post({ action: 'install', secrets, ref: 'someotherprojectref1' })).status).toBe(409)
    untouched()
  })

  it('reports what is in the database, reading only', async () => {
    rows = [{ name: 'bookings', mark: '' }]
    expect((await get()).body).toMatchObject({ state: 'ready', tables: { status: 'taken', names: ['bookings'] } })
    expect(sql).toHaveLength(1)
    expect(sql[0]).toMatch(/^select /)
  })

  it('installs, and never sends a key back', async () => {
    const r = await post({ action: 'install', secrets: { ...secrets, EXTRA: 'ignored' } })
    expect(r.status).toBe(200)
    expect(r.body.webhookUrl).toContain(`${REF}.supabase.co/functions/v1/payment-webhook`)
    expect(JSON.stringify(r.body)).not.toContain('private-value')
    expect(sql.join(' ')).not.toContain('private-value')
    expect(kit.setSecrets.mock.calls[0][2].map((s: { name: string }) => s.name)).toEqual(['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'])
    expect(kit.deploy).toHaveBeenCalledTimes(2)
  })

  it('refuses a live payment key', async () => {
    const r = await post({ action: 'install', secrets: { ...secrets, RAZORPAY_KEY_ID: 'rzp_live_abc' } })
    expect(r.status).toBe(400)
    expect(r.body.error).toMatch(/test keys/)
    untouched()
  })

  it('says what was already added when a later step is refused, without repeating Supabase’s text or any key', async () => {
    kit.deploy.mockRejectedValue(new Error('Supabase could not install the function create-payment (403)'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const r = await post({ action: 'install', secrets })
    expect(r.status).toBe(400)
    expect(r.body.error).toMatch(/permission/)
    expect(r.body.finished).toEqual(['the database tables', 'the private keys'])
    expect(JSON.stringify([r.body, log.mock.calls])).not.toContain('private-value')
    log.mockRestore()
  })

  it.each(["a@b.com'; drop table bookings; --", 'a b@c.com', 'a\\@c.com', "o'neil@c.com", ''])('never puts an unsafe email into the database: %s', async email => {
    expect((await post({ action: 'add-owner', email })).status).toBe(400)
    expect(sql).toEqual([])
  })

  it('makes an existing account the business owner, and says when there is none', async () => {
    const installed = (found: number) => (q: string) => (q.startsWith('with found') ? [{ n: found }] : ['business_owners', 'services', 'bookings', 'invoices', 'payment_events'].map(name => ({ name, mark: 'wyber-booking-kit' })))
    rows = installed(1)
    expect((await post({ action: 'add-owner', email: 'Owner@Example.test' })).body).toEqual({ ok: true })
    expect(sql.at(-1)).toContain("lower(email) = 'owner@example.test'")
    rows = installed(0)
    expect((await post({ action: 'add-owner', email: 'nobody@example.test' })).status).toBe(404)
  })

  it('stops repeated tries', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 8; i++) statuses.push((await post({ action: 'unknown' })).status)
    expect(statuses.filter(s => s === 429)).toHaveLength(2)
  })
})

describe('disconnecting Supabase', () => {
  it('also removes the saved setup access', () => {
    expect(readFileSync('src/app/api/connectors/route.ts', 'utf8')).toContain("service === 'supabase' ? ['supabase', 'supabase-oauth'] : [service]")
  })
})
