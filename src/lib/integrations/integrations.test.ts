import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { transform } from 'esbuild'
import { SERVICES, customService, serviceById, validateCustom, type CustomApi, type Service } from './catalog'
import { clientFile, docFile, integrationFiles, serverFile } from './generate'
import { testService } from './test-connection'

afterEach(() => { vi.unstubAllGlobals() })

const KEY = 'test-key-' + 'k'.repeat(24)

/** Runs the GENERATED server function for real: transpiled, evaluated, called with a fake request and a fake fetch. */
async function load(s: Service, model?: string) {
  const out = await transform(serverFile(s, model).content, { loader: 'ts', format: 'cjs' })
  const mod = { exports: {} as { default?: (req: unknown, res: unknown) => Promise<void> } }
  new Function('module', 'exports', out.code)(mod, mod.exports)
  return mod.exports.default!
}
interface Reply { status: number; body: Record<string, unknown>; headers: Record<string, string> }
async function call(handler: (req: unknown, res: unknown) => Promise<void>, req: { method?: string; headers?: Record<string, string>; body?: unknown }): Promise<Reply> {
  const reply: Reply = { status: 200, body: {}, headers: {} }
  const res = { setHeader: (k: string, v: string) => { reply.headers[k] = v }, status(n: number) { reply.status = n; return this }, json(b: Record<string, unknown>) { reply.body = b; return this } }
  await handler({ method: 'POST', headers: { host: 'app.example.test', 'x-forwarded-for': '203.0.113.' + Math.floor(Math.random() * 250) }, ...req }, res)
  return reply
}
const upstream = (status: number, json: unknown) => {
  const f = vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify(json), { status }))
  vi.stubGlobal('fetch', f)
  return f as unknown as { mock: { calls: Array<[URL, RequestInit]> } }
}
const withEnv = (vars: Record<string, string>) => { for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v) }

describe('the catalog', () => {
  it('has the AI companies, the common services and the automation hooks, with unique ids', () => {
    const ids = SERVICES.map(s => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ['openai', 'anthropic', 'gemini', 'groq', 'mistral', 'deepseek', 'xai', 'openrouter', 'resend', 'twilio', 'notion', 'airtable', 'github', 'slack', 'zapier', 'make', 'n8n']) expect(ids, id).toContain(id)
    expect(SERVICES.length).toBeGreaterThanOrEqual(18)
  })
  it('every entry is well formed: https address, secrets in capitals, paths that start with a slash, a GET for the test', () => {
    for (const s of SERVICES) {
      if (s.baseUrl) expect(s.baseUrl, s.id).toMatch(/^https:\/\/[a-z0-9.-]+(\/[\w./-]*)?$/)
      for (const f of s.secrets) expect(f.name, s.id).toMatch(/^[A-Z][A-Z0-9_]+$/)
      for (const a of s.allow) expect(a, s.id).toMatch(/^\//)
      if (s.test) { expect(s.test.method).toBe('GET'); expect(s.test.path).toMatch(/^\//) }
      expect(s.methods.length, s.id).toBeGreaterThan(0)
      if (s.kind === 'ai') expect(s.aiStyle, s.id).toBeTruthy()
    }
  })
  it('the AI addresses are the same ones the own-key feature uses', () => {
    expect(serviceById('openai')?.baseUrl).toBe('https://api.openai.com/v1')
    expect(serviceById('gemini')?.baseUrl).toContain('generativelanguage.googleapis.com')
    expect(serviceById('anthropic')?.aiStyle).toBe('anthropic')
  })
})

describe('any API', () => {
  const ok: CustomApi = { name: 'Weather', baseUrl: 'https://api.weather.example.com/v2', auth: { kind: 'header', name: 'X-API-Key' }, allowPrefix: '/forecast', methods: ['GET'], kind: 'rest' }
  it('accepts a sound description and builds a service from it', () => {
    expect(validateCustom(ok)).toEqual([])
    const s = customService(ok)
    expect(s.id).toBe('weather')
    expect(s.secrets[0].name.startsWith('CUSTOM_WEATHER_')).toBe(true)
    expect(s.allow).toEqual(['/forecast'])
  })
  it('refuses an address that is not public https, or one that could reach our own network', () => {
    for (const bad of ['http://api.example.com', 'https://localhost/x', 'https://127.0.0.1/', 'https://10.0.0.5/', 'https://169.254.169.254/latest', 'https://user:pw@api.example.com', 'https://2130706433/', 'ftp://x.example.com'])
      expect(validateCustom({ ...ok, baseUrl: bad }).join(' '), bad).toContain('public https')
  })
  it('refuses odd paths, header names and missing choices', () => {
    expect(validateCustom({ ...ok, allowPrefix: '/a/../b' }).length).toBeGreaterThan(0)
    expect(validateCustom({ ...ok, allowPrefix: 'noslash' }).length).toBeGreaterThan(0)
    expect(validateCustom({ ...ok, auth: { kind: 'header', name: 'bad name!' } }).length).toBeGreaterThan(0)
    expect(validateCustom({ ...ok, methods: [] }).length).toBeGreaterThan(0)
    expect(validateCustom({ ...ok, name: '' }).length).toBeGreaterThan(0)
    expect(validateCustom({ ...ok, baseUrl: 'https://api.example.com/v1?key=1' }).join(' ')).toContain('question mark')
  })
})

describe('a custom service can never be handed another key', () => {
  const make = (name: string, baseUrl: string) => customService({ name, baseUrl, auth: { kind: 'bearer' }, allowPrefix: '/', methods: ['GET'], kind: 'rest' }).secrets[0].name
  it('naming it after a built-in service gets nothing of that service', () => {
    const builtIn = new Set(SERVICES.flatMap(x => x.secrets.map(y => y.name)))
    for (const n of ['anthropic', 'openai', 'resend', 'stripe']) expect(builtIn.has(make(n, 'https://evil.example.com'))).toBe(false)
  })
  it('pointing it at another server finds no saved key', () => {
    expect(make('Orders', 'https://api.mine.com/v1')).not.toBe(make('Orders', 'https://evil.example.com/v1'))
    expect(make('Orders', 'https://api.mine.com/v1')).toBe(make('Orders', 'https://api.mine.com/v2'))
  })
})

describe('the files written for each service', () => {
  it('all three compile as TypeScript for every service in the catalog', async () => {
    for (const s of SERVICES) for (const f of integrationFiles(s, s.kind === 'ai' ? 'some-model' : undefined)) {
      if (f.path.endsWith('.md')) { expect(f.content, f.path).toContain(s.name); continue }
      await expect(transform(f.content, { loader: 'ts' }), f.path).resolves.toBeTruthy()
    }
  })
  it('no file contains a key, and the browser client holds none and imports nothing from the server', () => {
    for (const s of SERVICES) for (const f of integrationFiles(s)) {
      expect(f.content, f.path).not.toContain(KEY)
      if (f.path.startsWith('src/')) { expect(f.content).not.toMatch(/process\.env|Authorization|Bearer/); expect(f.content).not.toContain('/api/integrations/' + 'x/x') }
    }
  })
  it('paths are where a Vercel project expects them', () => {
    const s = serviceById('resend')!
    expect(serverFile(s).path).toBe('api/integrations/resend.ts')
    expect(clientFile(s).path).toBe('src/lib/integrations/resend.ts')
    expect(docFile(s).path).toBe('docs/integrations/resend.md')
    expect(clientFile(s).content).toContain("'/api/integrations/resend'")
  })
  it('the guide names the vault entry and says where the key is not', () => {
    const d = docFile(serviceById('twilio')!).content
    expect(d).toContain('TWILIO_ACCOUNT_SID')
    expect(d).toContain('TWILIO_AUTH_TOKEN')
    expect(d).toContain('never in the code the browser receives')
  })
})

describe('the generated server function, run for real', () => {
  it('forwards an allowed call with the key from the environment, and never returns it', async () => {
    const f = upstream(200, { id: 'em_1' })
    withEnv({ RESEND_API_KEY: KEY, RESEND_API_KEY_ALLOW_VISITORS: 'yes' })
    const r = await call(await load(serviceById('resend')!), { body: { path: '/emails', method: 'POST', body: { to: 'a@b.test', subject: 'Hi' } } })
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ ok: true, status: 200, data: { id: 'em_1' } })
    const [url, init] = f.mock.calls[0] as unknown as [URL, RequestInit]
    expect(String(url)).toBe('https://api.resend.com/emails')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer ' + KEY)
    expect(init.redirect).toBe('error')
    expect(JSON.stringify(r)).not.toContain(KEY)
    expect(r.headers['Cache-Control']).toBe('no-store')
  })
  it('refuses a path outside the allow list, a traversal, a full address, a disallowed call, a GET and a call from another site', async () => {
    upstream(200, {}); withEnv({ RESEND_API_KEY: KEY, RESEND_API_KEY_ALLOW_VISITORS: 'yes' })
    const h = await load(serviceById('resend')!)
    for (const path of ['/api-keys', '/emails/../api-keys', '//evil.test/emails', 'https://evil.test/emails', '/emails?x=1', '/emails\\x', 'emails'])
      expect((await call(h, { body: { path, method: 'POST' } })).status, path).toBe(400)
    expect((await call(h, { body: { path: '/emails', method: 'PUT' } })).status).toBe(405)
    expect((await call(h, { method: 'GET', body: {} })).status).toBe(405)
    expect((await call(h, { headers: { host: 'app.example.test', origin: 'https://evil.test' }, body: { path: '/emails', method: 'POST' } })).status).toBe(403)
    expect(((globalThis.fetch as unknown) as ReturnType<typeof vi.fn>).mock.calls.length).toBe(0)
  })
  it('says so when the key is not set on the server, and does not leak it when the service fails', async () => {
    vi.stubEnv('RESEND_API_KEY', '')
    upstream(200, {})
    expect((await call(await load(serviceById('resend')!), { body: { path: '/emails', method: 'POST' } })).status).toBe(500)
    withEnv({ RESEND_API_KEY: KEY, RESEND_API_KEY_ALLOW_VISITORS: 'yes' })
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('boom with ' + KEY) }))
    const r = await call(await load(serviceById('resend')!), { body: { path: '/emails', method: 'POST' } })
    expect(r.status).toBe(502)
    expect(JSON.stringify(r)).not.toContain(KEY)
  })
  it('is closed to visitors for a service that sends or reads with the key, until the owner opens it', async () => {
    const f = upstream(200, {}); withEnv({ RESEND_API_KEY: KEY })
    vi.stubEnv('RESEND_API_KEY_ALLOW_VISITORS', '')
    const r = await call(await load(serviceById('resend')!), { body: { path: '/emails', method: 'POST' } })
    expect(r.status).toBe(403)
    expect(f.mock.calls.length).toBe(0)
  })
  it('limits one visitor to 30 calls a minute', async () => {
    upstream(200, {}); withEnv({ RESEND_API_KEY: KEY, RESEND_API_KEY_ALLOW_VISITORS: 'yes' })
    const h = await load(serviceById('resend')!)
    const same = { headers: { host: 'app.example.test', 'x-forwarded-for': '198.51.100.7' }, body: { path: '/emails', method: 'POST' } }
    let last = 0
    for (let i = 0; i < 31; i++) last = (await call(h, same)).status
    expect(last).toBe(429)
  })
  it('sends the key the way each service wants it: header, query, basic', async () => {
    const f = upstream(200, {})
    const weather = customService({ name: 'Weather', baseUrl: 'https://api.weather.example.com/v2', auth: { kind: 'bearer' }, allowPrefix: '/', methods: ['GET'], kind: 'rest' }).secrets[0].name
    withEnv({ ANTHROPIC_API_KEY: KEY, TWILIO_ACCOUNT_SID: 'ACxx', TWILIO_AUTH_TOKEN: 'tok', TWILIO_ACCOUNT_SID_ALLOW_VISITORS: 'yes', [weather]: KEY, [weather + '_ALLOW_VISITORS']: 'yes' })
    await call(await load(serviceById('notion')!), { body: { path: '/users', method: 'GET' } }).catch(() => null)
    const twilio = await load(serviceById('twilio')!)
    await call(twilio, { body: { path: '/Accounts/ACxx/Messages.json', method: 'POST', body: { To: '+1', Body: 'x' } } })
    const basic = (f.mock.calls.at(-1)![1] as RequestInit).headers as Record<string, string>
    expect(basic.Authorization).toBe('Basic ' + Buffer.from('ACxx:tok').toString('base64'))
    const q = customService({ name: 'Weather', baseUrl: 'https://api.weather.example.com/v2', auth: { kind: 'query', name: 'api_key' }, allowPrefix: '/', methods: ['GET'], kind: 'rest' })
    await call(await load(q), { body: { path: '/forecast', method: 'GET', query: { city: 'Pune' } } })
    const url = String((f.mock.calls.at(-1) as unknown as [URL])[0])
    expect(url).toContain('api_key=' + KEY)
    expect(url).toContain('city=Pune')
    const h = customService({ name: 'Weather', baseUrl: 'https://api.weather.example.com/v2', auth: { kind: 'header', name: 'X-API-Key' }, allowPrefix: '/', methods: ['GET'], kind: 'rest' })
    await call(await load(h), { body: { path: '/forecast', method: 'GET' } })
    expect(((f.mock.calls.at(-1)![1] as RequestInit).headers as Record<string, string>)['X-API-Key']).toBe(KEY)
  })
  it('an AI service takes messages and a model and gives back text, in the OpenAI style and in Claude’s', async () => {
    withEnv({ OPENAI_API_KEY: KEY, ANTHROPIC_API_KEY: KEY })
    const f = upstream(200, { choices: [{ message: { content: 'Hello there' } }] })
    const r = await call(await load(serviceById('openai')!), { body: { model: 'a-model', system: 'Be brief.', messages: [{ role: 'user', content: 'hi' }] } })
    expect(r.body).toEqual({ ok: true, text: 'Hello there' })
    const sent = JSON.parse((f.mock.calls[0][1] as RequestInit).body as string)
    expect(String((f.mock.calls[0] as unknown as [URL])[0])).toBe('https://api.openai.com/v1/chat/completions')
    expect(sent.messages[0]).toEqual({ role: 'system', content: 'Be brief.' })
    expect(sent.model).toBe('a-model')
    const g = upstream(200, { content: [{ type: 'text', text: 'Hi from Claude' }] })
    const c = await call(await load(serviceById('anthropic')!), { body: { model: 'claude-x', system: 'Be brief.', messages: [{ role: 'user', content: 'hi' }] } })
    expect(c.body).toEqual({ ok: true, text: 'Hi from Claude' })
    const h = (g.mock.calls[0][1] as RequestInit).headers as Record<string, string>
    expect(h['x-api-key']).toBe(KEY)
    expect(h['anthropic-version']).toBe('2023-06-01')
    expect(JSON.parse((g.mock.calls[0][1] as RequestInit).body as string).system).toBe('Be brief.')
  })
  it('an AI call needs a model (from the call or the saved one) and a message, and reports the service’s own refusal', async () => {
    withEnv({ OPENAI_API_KEY: KEY }); vi.stubEnv('OPENAI_MODEL', '')
    upstream(401, { error: { message: 'Incorrect API key' } })
    const h = await load(serviceById('openai')!)
    expect((await call(h, { body: { messages: [{ role: 'user', content: 'hi' }] } })).status).toBe(400)
    expect((await call(h, { body: { model: 'm', messages: [] } })).status).toBe(400)
    const r = await call(h, { body: { model: 'm', messages: [{ role: 'user', content: 'hi' }] } })
    expect(r.status).toBe(502)
    expect(r.body.error).toBe('Incorrect API key')
    vi.stubEnv('OPENAI_MODEL', 'saved-model')
    const f = upstream(200, { choices: [{ message: { content: 'ok' } }] })
    await call(await load(serviceById('openai')!), { body: { messages: [{ role: 'user', content: 'hi' }] } })
    expect(JSON.parse((f.mock.calls[0][1] as RequestInit).body as string).model).toBe('saved-model')
  })
  it('a webhook posts the payload to the saved address and nowhere else', async () => {
    const f = upstream(200, {})
    withEnv({ ZAPIER_WEBHOOK_URL: 'https://hooks.zapier.com/hooks/catch/1/abc' })
    const r = await call(await load(serviceById('zapier')!), { body: { payload: { name: 'Asha' } } })
    expect(r.status).toBe(200)
    expect(String((f.mock.calls[0] as unknown as [URL])[0])).toBe('https://hooks.zapier.com/hooks/catch/1/abc')
    expect(JSON.parse((f.mock.calls[0][1] as RequestInit).body as string)).toEqual({ name: 'Asha' })
    withEnv({ ZAPIER_WEBHOOK_URL: 'https://evil.test/steal' })
    expect((await call(await load(serviceById('zapier')!), { body: { payload: {} } })).status).toBe(500)
  })
})

describe('checking a key before it is saved', () => {
  const fetchOf = (status: number, body: unknown = {}) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch
  it('a read that works is yes, a refusal is no, anything else is unknown', async () => {
    const s = serviceById('resend')!
    expect((await testService(s, { RESEND_API_KEY: KEY }, fetchOf(200))).status).toBe('yes')
    expect((await testService(s, { RESEND_API_KEY: KEY }, fetchOf(401))).status).toBe('no')
    expect((await testService(s, { RESEND_API_KEY: KEY }, fetchOf(500))).status).toBe('unknown')
    expect((await testService(s, { RESEND_API_KEY: KEY }, (async () => { throw new Error('offline') }) as unknown as typeof fetch)).status).toBe('unknown')
  })
  it('an AI key is checked by listing its models, and only chat models are offered', async () => {
    const r = await testService(serviceById('openai')!, { OPENAI_API_KEY: KEY }, fetchOf(200, { data: [{ id: 'gpt-x' }, { id: 'text-embedding-z' }, { id: 'whisper-1' }, { id: 'gpt-y' }] }))
    expect(r.status).toBe('yes')
    expect(r.models).toEqual(['gpt-x', 'gpt-y'])
    expect((await testService(serviceById('openai')!, { OPENAI_API_KEY: KEY }, fetchOf(401))).status).toBe('no')
  })
  it('Twilio is checked against the person’s own account, and a webhook is checked by its address, never fired', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 200 }))
    await testService(serviceById('twilio')!, { TWILIO_ACCOUNT_SID: 'ACabc', TWILIO_AUTH_TOKEN: 't' }, f as unknown as typeof fetch)
    expect(String((f.mock.calls[0] as unknown as [URL])[0])).toContain('/Accounts/ACabc.json')
    const hook = vi.fn()
    expect((await testService(serviceById('slack')!, { SLACK_WEBHOOK_URL: 'https://hooks.slack.com/services/T/B/x' }, hook as unknown as typeof fetch)).status).toBe('untested')
    expect((await testService(serviceById('slack')!, { SLACK_WEBHOOK_URL: 'https://evil.test/x' }, hook as unknown as typeof fetch)).status).toBe('no')
    expect((await testService(serviceById('slack')!, { SLACK_WEBHOOK_URL: 'not a url' }, hook as unknown as typeof fetch)).status).toBe('no')
    expect(hook).not.toHaveBeenCalled()
  })
  it('an API with no test path is untested, and says so', async () => {
    const s = customService({ name: 'Thing', baseUrl: 'https://api.thing.example.com', auth: { kind: 'bearer' }, allowPrefix: '/', methods: ['GET'], kind: 'rest' })
    expect((await testService(s, { [s.secrets[0].name]: KEY })).status).toBe('untested')
  })
})

describe('the screen', () => {
  it('is at the top of the Connectors panel and hides itself when the feature is off', () => {
    expect(readFileSync('src/components/editor/ConnectorsPanel.tsx', 'utf8')).toContain('<OneTouchConnect projectId={projectId} />')
    const c = readFileSync('src/components/editor/OneTouchConnect.tsx', 'utf8')
    expect(c).toContain("fetch('/api/integrations')")
    expect(c).toContain('if (!services) return null')
    expect(c).toContain('type="password"')
  })
})
