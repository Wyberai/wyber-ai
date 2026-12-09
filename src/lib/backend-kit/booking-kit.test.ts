import { describe, it, expect, vi, afterEach } from 'vitest'
import crypto from 'node:crypto'
import ts from 'typescript'
import { CREATE_PAYMENT_FUNCTION, PAYMENT_WEBHOOK_FUNCTION } from './booking-functions'
import { BOOKING_SCHEMA_SQL } from './booking-schema'
import { installBookingBackend } from './install'
import { scanForExposedSecrets } from '@/lib/security-scan'
import { tablesWithoutRls, openWritePolicies } from '@/lib/security-data-access'

// The functions are run for real, with Deno, the database and the outside services stood in. The database rules
// themselves were checked against a throwaway Postgres (recorded in the commit), which this test suite does not include.

type Handler = (req: Request) => Promise<Response>
function load(source: string, env: Record<string, string>, createClient: unknown, fetchImpl: unknown): Handler {
  const js = ts.transpileModule(source.replace(/^import .*\n/, ''), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  let handler: Handler | undefined
  const Deno = { env: { get: (n: string) => env[n] }, serve: (h: Handler) => { handler = h } }
  new Function('Deno', 'createClient', 'fetch', js)(Deno, createClient, fetchImpl)
  return handler!
}

const ENV = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', RAZORPAY_KEY_ID: 'rzp_test_1', RAZORPAY_KEY_SECRET: 's', RAZORPAY_WEBHOOK_SECRET: 'hook', RESEND_API_KEY: 'r', MAIL_FROM: 'shop@x.test' }

describe('payment notices', () => {
  const calls: unknown[] = []
  const mails: unknown[] = []
  const setup = (outcome: string, failRecord = false, failMail = false) => {
    calls.length = 0; mails.length = 0
    const admin = {
      rpc: async (name: string, args: unknown) => { calls.push([name, args]); return failRecord ? { error: 'db down' } : { data: outcome, error: null } },
      from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { customer_id: 'c', starts_at: '2027-01-01T05:00:00Z' } }) }) }) }),
      auth: { admin: { getUserById: async () => ({ data: { user: { email: 'asha@x.test' } } }) } },
    }
    return load(PAYMENT_WEBHOOK_FUNCTION, ENV, () => admin, async (_u: string, init: { body: string }) => { if (failMail) throw new Error('mail down'); mails.push(JSON.parse(init.body)); return new Response('{}') })
  }
  const body = JSON.stringify({ event: 'order.paid', payload: { order: { entity: { id: 'order_1', amount_paid: 30000, currency: 'INR', notes: { booking_id: 'b1' } } } } })
  const send = (handler: Handler, text = body, secret = 'hook') => handler(new Request('https://x/f', { method: 'POST', body: text, headers: { 'x-razorpay-signature': crypto.createHmac('sha256', secret).update(text).digest('hex'), 'x-razorpay-event-id': 'evt_1' } }))

  it('records a correctly signed payment and emails once', async () => {
    expect((await send(setup('paid'))).status).toBe(200)
    expect(calls).toEqual([['record_payment', { p_event_id: 'evt_1', p_booking_id: 'b1', p_order_id: 'order_1', p_amount: 30000, p_currency: 'INR' }]])
    expect(mails).toHaveLength(1)
  })
  it('sends no second email for a repeated notice', async () => {
    await send(setup('duplicate'))
    expect(mails).toHaveLength(0)
  })
  it('refuses a wrong or missing signature, or a changed body, before touching anything', async () => {
    const handler = setup('paid')
    expect((await send(handler, body, 'guess')).status).toBe(401)
    expect((await handler(new Request('https://x/f', { method: 'POST', body }))).status).toBe(401)
    const signed = crypto.createHmac('sha256', 'hook').update(body).digest('hex')
    expect((await handler(new Request('https://x/f', { method: 'POST', body: body.replace('30000', '100'), headers: { 'x-razorpay-signature': signed } }))).status).toBe(401)
    expect(calls).toEqual([])
  })
  it('asks to be sent again when the database fails, but not when only the email does', async () => {
    expect((await send(setup('paid', true))).status).toBe(500)
    expect((await send(setup('paid', false, true))).status).toBe(200)
  })
  it('ignores other kinds of notice', async () => {
    expect((await send(setup('paid'), JSON.stringify({ event: 'payment.failed' }))).status).toBe(200)
    expect(calls).toEqual([])
  })
})

describe('starting a payment', () => {
  const orders: { amount: number }[] = []
  const setup = (booking: Record<string, unknown> | null, userId: string | null = 'c') => {
    orders.length = 0
    const row = booking ? { id: 'b1', customer_id: 'c', amount_paise: 30000, status: 'pending', payment_order_id: null, ...booking } : null
    const client = () => ({
      auth: { getUser: async () => ({ data: { user: userId ? { id: userId } : null } }) },
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row }), single: async () => ({ data: row }) }) }),
        update: (change: Record<string, unknown>) => ({ eq: () => ({ is: async () => { if (row && !row.payment_order_id) Object.assign(row, change) } }) }),
      }),
    })
    return load(CREATE_PAYMENT_FUNCTION, ENV, client, async (_u: string, init: { body: string }) => { orders.push(JSON.parse(init.body)); return new Response(JSON.stringify({ id: 'order_9' })) })
  }
  const ask = (handler: Handler, extra = {}) => handler(new Request('https://x/f', { method: 'POST', headers: { Authorization: 'Bearer t' }, body: JSON.stringify({ bookingId: 'b1', amount: 1, ...extra }) }))

  it('charges the amount in the database, whatever the browser sends', async () => {
    const res = await ask(setup({}))
    expect(await res.json()).toEqual({ orderId: 'order_9', amount: 30000, keyId: 'rzp_test_1' })
    expect(orders[0].amount).toBe(30000)
  })
  it('reuses the booking’s order instead of making another', async () => {
    expect(await (await ask(setup({ payment_order_id: 'order_1' }))).json()).toMatchObject({ orderId: 'order_1' })
    expect(orders).toHaveLength(0)
  })
  it.each([['no sign-in', {}, null, 401], ['someone else’s booking', { customer_id: 'other' }, 'c', 404], ['a paid booking', { status: 'paid' }, 'c', 409]] as const)('refuses %s', async (_n, booking, user, status) => {
    expect((await ask(setup(booking, user))).status).toBe(status)
    expect(orders).toHaveLength(0)
  })
  it('never returns the private keys', async () => {
    const text = await (await ask(setup({}))).text()
    expect(text).not.toContain('KEY_SECRET')
    expect(text).not.toContain('service')
  })
})

describe('installing into a Supabase project', () => {
  const ref = 'abcdefghijklmnopqrst'
  const secrets = { RAZORPAY_KEY_ID: 'rzp_test_abc', RAZORPAY_KEY_SECRET: 's', RAZORPAY_WEBHOOK_SECRET: 'w' }
  const requests: { url: string; init: RequestInit }[] = []
  const stub = (existing: { name: string; mark: string }[]) => {
    requests.length = 0
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      requests.push({ url: String(url), init })
      const isCheck = String(init?.body ?? '').includes('obj_description')
      return new Response(JSON.stringify(isCheck ? existing : []), { status: 200, headers: { 'content-type': 'application/json' } })
    })
  }
  afterEach(() => vi.unstubAllGlobals())

  it('creates the database, saves the secrets and installs both functions', async () => {
    stub([])
    expect((await installBookingBackend('token', ref, secrets)).webhookUrl).toBe(`https://${ref}.supabase.co/functions/v1/payment-webhook`)
    const paths = requests.map(r => r.url.replace('https://api.supabase.com/v1/projects/' + ref, ''))
    expect(paths).toEqual(['/database/query', '/database/query', '/secrets', '/functions/deploy?slug=create-payment', '/functions/deploy?slug=payment-webhook'])
    const form = requests[4].init.body as FormData
    expect(JSON.parse(String(form.get('metadata')))).toMatchObject({ name: 'payment-webhook', verify_jwt: false, entrypoint_path: 'index.ts' })
    expect(JSON.parse(String((requests[3].init.body as FormData).get('metadata'))).verify_jwt).toBe(true)
  })
  it('changes nothing when the database already uses those table names', async () => {
    stub([{ name: 'bookings', mark: '' }])
    await expect(installBookingBackend('token', ref, secrets)).rejects.toThrow('Nothing was changed')
    expect(requests).toHaveLength(1)
  })
  it('can be run again on its own tables', async () => {
    stub([{ name: 'bookings', mark: 'wyber-booking-kit' }])
    await expect(installBookingBackend('token', ref, secrets)).resolves.toBeTruthy()
  })
  it('refuses live payment keys during the trial, before contacting Supabase', async () => {
    stub([])
    await expect(installBookingBackend('token', ref, { ...secrets, RAZORPAY_KEY_ID: 'rzp_live_abc' })).rejects.toThrow('test keys')
    expect(requests).toEqual([])
  })
})

describe('the kit passes our own security checks', () => {
  const files = { 'supabase/schema.sql': { content: BOOKING_SCHEMA_SQL }, 'supabase/functions/payment-webhook/index.ts': { content: PAYMENT_WEBHOOK_FUNCTION }, 'supabase/functions/create-payment/index.ts': { content: CREATE_PAYMENT_FUNCTION } }
  it('has row-level security on every table, no open write rule and no key in the code', () => {
    expect(tablesWithoutRls(files)).toEqual([])
    expect(openWritePolicies(files)).toEqual([])
    expect(scanForExposedSecrets(files).ok).toBe(true)
  })
})
