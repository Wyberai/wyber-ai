// Figma import, the Composio connection service, and attaching a customer's own domain: each asked with a good answer, a refusal, an outage
// and a hang. A step that did not work is never reported as a success, nobody is shown a service's own text, and nothing waits forever.
import { describe, it, expect } from 'vitest'
import { figmaMessage, importFromFigma } from '../figma-import'
import { composioMessage, isToolkitName, withTimeout } from '../composio-safe'
import { attachDomain, connectionStatus } from '../domains/vercel'

const json = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
const TOKEN = 'FIGMATOKENVALUE-abcdef123456'
const FILE = { name: 'Shop', document: { children: [{ id: '0:1', name: 'Home' }, { id: '0:2', name: 'About' }] } }
const writes = { ok: async () => ({ ok: true as const, text: 'export default function Page() { return null }' }) }

describe('Figma import', () => {
  const run = (figma: () => Response | Promise<Response>, write = writes.ok) => importFromFigma({ fileKey: 'abc123', token: TOKEN, write, fetchFigma: (async () => figma()) as unknown as typeof fetch })

  it('turns a good file into code and lists its pages', async () => {
    const r = await run(() => json(200, FILE))
    expect(r).toMatchObject({ ok: true, fileName: 'Shop', pages: [{ name: 'Home', id: '0:1' }, { name: 'About', id: '0:2' }] })
  })

  const CASES: Array<[string, () => Response, number, RegExp]> = [
    ['a token Figma refuses (401)', () => json(401, { err: 'Invalid token' }), 400, /new personal access token/],
    ['a token that cannot open the file (403)', () => json(403, { err: 'Forbidden' }), 400, /cannot open that file/],
    ['a file that is not there (404)', () => json(404, { err: 'Not found' }), 400, /could not find that file/],
    ['Figma being busy (429)', () => json(429, {}), 429, /limiting requests/],
    ['Figma being down (500)', () => json(500, 'oops'), 502, /not answering/],
    ['Figma answering with a web page (503)', () => json(503, '<html>maintenance</html>'), 502, /not answering/],
  ]
  for (const [name, answer, status, says] of CASES) {
    it(`${name}: says so in plain words, with the right status, and shows nothing of Figma's text or the token`, async () => {
      const r = await run(answer)
      expect(r.ok).toBe(false)
      if (r.ok) return
      expect(r.status).toBe(status)
      expect(r.error).toMatch(says)
      expect(r.error).not.toContain(TOKEN)
      expect(r.error).not.toMatch(/Invalid token|Forbidden|maintenance|oops/)
    })
  }

  it('Figma not being reachable is a plain sentence, not a crash', async () => {
    const r = await importFromFigma({ fileKey: 'abc123', token: TOKEN, write: writes.ok, fetchFigma: (async () => { throw new TypeError('fetch failed') }) as unknown as typeof fetch })
    expect(r).toMatchObject({ ok: false, status: 502 })
    expect(JSON.stringify(r)).not.toContain('fetch failed')
  })

  it('a reply that is not a file, and a file with no pages, are refused kindly', async () => {
    expect((await run(() => json(200, 'not json at all'))).ok).toBe(false)
    expect(await run(() => json(200, { name: 'Empty', document: { children: [] } }))).toMatchObject({ ok: false, status: 400, error: expect.stringMatching(/no pages/) })
  })

  it('an AI step that fails is never reported as a success with empty code', async () => {
    for (const write of [async () => ({ ok: false as const, status: 500 }), async () => ({ ok: true as const, text: '   ' }), async () => { throw new Error('boom') }]) {
      const r = await run(() => json(200, FILE), write as never)
      expect(r).toMatchObject({ ok: false, status: 502 })
      expect((r as { error: string }).error).toMatch(/Nothing was changed/)
    }
  })

  it('has one sentence for every status it can be given', () => {
    for (const s of [0, 401, 403, 404, 429, 500, 503, 418]) expect(figmaMessage(s).length).toBeGreaterThan(20)
  })
})

describe('the Composio connection service', () => {
  it('says one plain sentence whatever shape its error takes, and never repeats the error', () => {
    const SECRET = 'COMPOSIOINTERNALDETAIL ak_live_123 https://backend.composio.dev/api/v3/x'
    const errors: unknown[] = [
      { status: 401, message: SECRET }, { statusCode: 403, message: SECRET }, { status: 404, message: SECRET }, { status: 429, message: SECRET },
      { status: 500, message: SECRET }, { status: 502, message: SECRET }, { code: 400, message: SECRET }, new Error(SECRET), 'a plain string ' + SECRET, null, undefined,
      Object.assign(new Error('x'), { name: 'TimeoutError' }),
    ]
    for (const e of errors) {
      const said = composioMessage(e)
      expect(said.length).toBeGreaterThan(20)
      expect(said).not.toMatch(/COMPOSIOINTERNAL|ak_live|backend\.composio/)
    }
    expect(composioMessage({ status: 429 })).toMatch(/busy/)
    expect(composioMessage({ status: 404 })).toMatch(/could not be found/)
    expect(composioMessage({ status: 500 })).toMatch(/not answering/)
    expect(composioMessage(Object.assign(new Error('x'), { name: 'TimeoutError' }))).toMatch(/took too long/)
  })

  it('gives up on a call that never answers, and lets a good one through', async () => {
    expect(await withTimeout(Promise.resolve('fine'), 1000)).toBe('fine')
    const t0 = Date.now()
    const err = await withTimeout(new Promise(() => {}), 60).then(() => null, e => e)
    expect(err).toBeInstanceOf(Error)
    expect(composioMessage(err)).toMatch(/took too long/)
    expect(Date.now() - t0).toBeLessThan(1500)
    await expect(withTimeout(Promise.reject(new Error('nope')), 1000)).rejects.toThrow('nope')
  })

  it('only short lowercase words are accepted as a service to connect', () => {
    for (const ok of ['gmail', 'googlesheets', 'hubspot', 'slack', 'google_calendar', 'zoho-crm']) expect(isToolkitName(ok)).toBe(true)
    for (const bad of ['', 'a', 'Gmail', 'gm ail', '../etc', 'gmail?x=1', 'x'.repeat(41), 'a;b', 123, null, undefined]) expect(isToolkitName(bad as never)).toBe(false)
  })
})

describe('attaching a customer\'s own domain', () => {
  const env = { VERCEL_TOKEN: 'VERCELTOKENVALUE-abcdef123456', VERCEL_PROJECT_ID: 'prj_1' }
  const f = (answer: () => Response | Promise<Response>) => (async () => answer()) as unknown as typeof fetch

  it('attaches the domain and www when Vercel says yes', async () => {
    const r = await attachDomain('shop.example', env, f(() => json(200, { verified: true })))
    expect(r).toEqual({ attached: true, verified: true })
  })
  it('treats "already added" as fine', async () => {
    const r = await attachDomain('shop.example', env, f(() => json(409, { error: { code: 'domain_already_in_use', message: 'already in use by this project' } })))
    expect(r.attached).toBe(true)
  })
  it('says our hosting did not answer, in plain words, for an outage, a refused token and an unreachable service', async () => {
    for (const answer of [() => json(500, 'oops'), () => json(503, '<html>x</html>'), () => json(401, { error: { message: 'Invalid token' } }), () => json(403, { error: { message: 'Not authorized' } }), () => { throw new TypeError('fetch failed') }]) {
      const r = await attachDomain('shop.example', env, f(answer))
      expect(r.attached).toBe(false)
      expect(r.error).toBeTruthy()
      expect(r.error).not.toMatch(/Invalid token|Not authorized|oops|fetch failed|VERCELTOKEN/)
    }
  })
  it('passes on Vercel\'s own reason when it is about the domain (for example it belongs to someone else)', async () => {
    const r = await attachDomain('shop.example', env, f(() => json(400, { error: { code: 'forbidden', message: 'The domain shop.example is already used by another account.' } })))
    expect(r.error).toContain('another account')
  })
})

describe('whether a customer\'s domain is live', () => {
  const env = { VERCEL_TOKEN: 'VERCELTOKENVALUE-abcdef123456', VERCEL_PROJECT_ID: 'prj_1' }
  const A = '76.76.21.21'
  const fetcher = (opts: { dns?: Response | 'down'; vercel?: Response | 'down'; site?: Response | 'down' }) => (async (url: string) => {
    const pick = (x: Response | 'down' | undefined, dflt: Response) => { if (x === 'down') throw new TypeError('fetch failed'); return x ?? dflt }
    if (String(url).includes('cloudflare-dns.com')) return pick(opts.dns, json(200, { Answer: [{ type: 1, data: A }] }))
    if (String(url).includes('api.vercel.com')) return pick(opts.vercel, json(200, { verified: true }))
    return pick(opts.site, new Response(null, { status: 200 }))
  }) as unknown as typeof fetch

  it('live when DNS points at us, Vercel has verified it and the site answers', async () => {
    expect(await connectionStatus('shop.example', env, fetcher({}))).toBe('live')
  })
  it('waiting for DNS when it does not point at us yet', async () => {
    expect(await connectionStatus('shop.example', env, fetcher({ dns: json(200, { Answer: [{ type: 1, data: '1.2.3.4' }] }) }))).toBe('dns_pending')
  })
  it('waiting for the certificate when Vercel has not verified it, or is down, or the site does not answer', async () => {
    expect(await connectionStatus('shop.example', env, fetcher({ vercel: json(200, { verified: false }) }))).toBe('certificate_pending')
    expect(await connectionStatus('shop.example', env, fetcher({ vercel: json(503, 'x') }))).toBe('certificate_pending')
    expect(await connectionStatus('shop.example', env, fetcher({ site: json(502, 'bad gateway') }))).toBe('certificate_pending')
  })
  it('needs attention (our side) when our own hosting token is refused, not "DNS pending" forever', async () => {
    expect(await connectionStatus('shop.example', env, fetcher({ vercel: json(401, { error: 'bad token' }) }))).toBe('needs_attention')
    expect(await connectionStatus('shop.example', env, fetcher({ vercel: json(403, {}) }))).toBe('needs_attention')
  })
})
