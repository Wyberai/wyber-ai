// Every service a customer can connect with their own key, asked about a good key, a wrong key, a real key with narrower permissions, and a service
// that is down, slow, busy, rude or unreachable. A fake service answers; nobody's key is used. What is checked for every one:
//   the verdict is the right one (so a careful customer with a narrow key is not turned away, and a wrong key is not saved),
//   nothing throws, no key appears in anything handed back, and a service that never answers does not hang the page.
import { describe, it, expect } from 'vitest'
import { SERVICES } from './catalog'
import { testService } from './test-connection'
import { checkKeys } from '../app-functions/providers'
import { checkNetlify, checkVercel } from '../own-hosting'
import { listModels } from '../own-model'

const json = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })

type Scenario = { name: string; reply: () => Response | Promise<Response>; expect: 'yes' | 'no' | 'limited' | 'unknown' }
const SCENARIOS: Scenario[] = [
  { name: 'a good key', reply: () => json(200, { data: [{ id: 'gpt-4o' }], models: [{ name: 'models/gemini-2.5-flash' }], teams: [], user: { username: 'sam' }, full_name: 'Sam' }), expect: 'yes' },
  { name: 'a wrong key (401)', reply: () => json(401, { error: 'Unauthorized: invalid token' }), expect: 'no' },
  { name: 'a revoked key (403 saying so)', reply: () => json(403, { error: { code: 'forbidden', invalidToken: true } }), expect: 'no' },
  { name: 'a wrong key told as a 400', reply: () => json(400, { message: 'API key is invalid', error: { message: 'API key not valid. Please pass a valid API key.' } }), expect: 'no' },
  { name: 'a real key that may not make this read (403)', reply: () => json(403, { message: 'Insufficient permissions: this key is missing the required scope' }), expect: 'limited' },
  { name: 'a send-only email key (401 restricted_api_key)', reply: () => json(401, { name: 'restricted_api_key', message: 'This API key is restricted to only send emails' }), expect: 'limited' },
  { name: 'a busy service (429)', reply: () => json(429, { error: 'rate limited' }), expect: 'unknown' },
  { name: 'a service that is down (500)', reply: () => json(500, 'Internal error'), expect: 'unknown' },
  { name: 'a service that is down (503)', reply: () => json(503, '<html>maintenance</html>'), expect: 'unknown' },
  { name: 'a service that moved (redirect)', reply: () => { throw new TypeError('redirect mode is set to error') }, expect: 'unknown' },
  { name: 'a service that cannot be reached', reply: () => { throw new TypeError('fetch failed') }, expect: 'unknown' },
]
const fakeFetch = (reply: Scenario['reply']): typeof fetch => (async () => reply()) as unknown as typeof fetch

const REST_AND_AI = SERVICES.filter(s => s.kind !== 'webhook' && (s.test || s.id === 'twilio'))
const secretsFor = (s: (typeof SERVICES)[number]) => Object.fromEntries(s.secrets.map((x, i) => [x.name, `SECRETVALUE${i}-${s.id}-abcdef123456`]))
const leaks = (value: unknown, secrets: Record<string, string>) => Object.values(secrets).some(v => JSON.stringify(value).includes(v))

describe('every service with a key check', () => {
  it('the matrix covers the whole catalog (a new service is picked up automatically)', () => {
    expect(REST_AND_AI.length).toBeGreaterThanOrEqual(15)
  })

  for (const sc of SCENARIOS) {
    describe(sc.name, () => {
      it.each(REST_AND_AI.map(s => [s.id, s] as const))('%s gets the verdict "' + sc.expect + '", throws nothing, and gives nothing away', async (_id, s) => {
        const secrets = secretsFor(s)
        const out = await testService(s, secrets, fakeFetch(sc.reply))
        expect(out.status, `${s.id}: ${JSON.stringify(out)}`).toBe(sc.expect)
        expect(leaks(out, secrets)).toBe(false)
      })
    })
  }

  it('a service that never answers is given up on in about ten seconds, and reported as unknown', async () => {
    const s = SERVICES.find(x => x.id === 'resend')!
    const hang: typeof fetch = ((_url: unknown, init?: RequestInit) => new Promise((_res, rej) => { init?.signal?.addEventListener('abort', () => rej(new DOMException('timed out', 'TimeoutError'))) })) as unknown as typeof fetch
    const t0 = Date.now()
    const out = await testService(s, secretsFor(s), hang)
    expect(out.status).toBe('unknown')
    expect(Date.now() - t0).toBeLessThan(13_000)
  }, 20_000)
})

describe('the same answers for the keys handled outside the catalog', () => {
  const asFetcher = (reply: Scenario['reply']) => async () => { const r = await reply(); return { status: r.status, text: await r.text() } }
  const KEYS = { stripe: { PAY_STRIPE_SECRET_KEY: 'STRIPEKEYVALUE-abcdef123456' }, razorpay: { PAY_RAZORPAY_KEY_ID: 'RZPIDVALUE-abcdef', PAY_RAZORPAY_KEY_SECRET: 'RZPSECRETVALUE-abcdef123456' }, dodo: { PAY_DODO_API_KEY: 'DODOKEYVALUE-abcdef123456' } } as const

  for (const sc of SCENARIOS) {
    it.each(['stripe', 'razorpay', 'dodo'] as const)(`payments, %s: ${sc.name}`, async (p) => {
      const out = await checkKeys(p, KEYS[p], asFetcher(sc.reply), 'test')
      expect(out).toBe(sc.expect)
    })
    it(`Vercel token: ${sc.name}`, async () => {
      const out = await checkVercel('VERCELTOKENVALUE-abcdef123456', '', fakeFetch(sc.reply))
      expect(out.status).toBe(sc.expect)
      expect(JSON.stringify(out)).not.toContain('VERCELTOKENVALUE')
    })
    it(`Netlify token: ${sc.name}`, async () => {
      const out = await checkNetlify('NETLIFYTOKENVALUE-abcdef123456', fakeFetch(sc.reply))
      expect(out.status).toBe(sc.expect)
    })
    it.each(['openai', 'anthropic', 'google', 'openrouter'] as const)(`own AI key, %s: ${sc.name}`, async (provider) => {
      const out = await listModels({ provider, key: 'AIKEYVALUE-abcdef123456' }, fakeFetch(sc.reply))
      expect(out.status).toBe(sc.expect)
      expect(JSON.stringify(out)).not.toContain('AIKEYVALUE')
    })
  }
})
