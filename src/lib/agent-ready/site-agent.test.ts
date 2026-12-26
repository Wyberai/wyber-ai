// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { extractActions } from './extract'
import { buildActionManifest, type ActionManifest } from './manifest'
import { toolsOf, toTool, checkArguments } from './tools'
import { submitAction, VIA_KEY, VIA_VALUE } from './submit'
import { handleRpc } from './rpc'
import { registerSiteTools, webmcpScript, injectWebMcp, WEBMCP_MARKER } from './webmcp'
import type { Ctx } from '../app-connect/handler'
import { FORM_LIMITS } from '../app-connect/handler'

const PID = '11111111-2222-3333-4444-555555555555'
const SRC = {
  'src/App.tsx': { content: `<h2>Book a service</h2><form>
    <input name="name" required /><input type="email" name="email" required /><input type="tel" name="phone" />
    <input type="date" name="day" required /><select name="service"><option value="">Choose</option><option>Full service</option><option>Puncture</option></select>
    <label><input type="checkbox" name="pickup" /> Pick up my bike</label><textarea name="message"></textarea><button>Request</button></form>` },
}
const manifestFor = (connected: boolean): ActionManifest => buildActionManifest({ projectId: PID, name: 'Spoke and Chain', url: 'https://wyberai.com/app/spoke', actions: extractActions(SRC), connected })
const ACTION = (connected = true) => manifestFor(connected).actions[0]

function fakeCtx(over: { choices?: Record<string, { on: boolean }>; runFails?: boolean; publicProject?: boolean; limits?: Record<string, number> } = {}) {
  const runs: unknown[] = []
  const told: string[] = []
  const hits = new Map<string, number>()
  const ctx: Ctx = {
    store: {
      project: async () => (over.publicProject === false ? null : { id: PID, user_id: 'u1', name: 'Spoke', is_public: true, published_url: 'https://wyberai.com/app/spoke' }),
      choices: async () => (over.choices ?? { gmail: { on: true } }) as never,
      ownerEmail: async () => 'owner@example.test',
    },
    ip: '1.2.3.4',
    allow: async (key, max) => { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return n <= (over.limits?.[key.split(':')[1]] ?? max) },
    run: async (_o, job) => { if (over.runFails) throw new Error('down'); runs.push(job) },
    broken: async (_o, _p, id) => { told.push(id) },
    received: async () => { told.push('received') },
  }
  return { ctx, runs, told, hits }
}
const GOOD = { name: 'Asha', email: 'asha@example.test', day: '2026-12-20', service: 'full service', pickup: true }

describe('tools', () => {
  it('turns an action into a tool with a schema an assistant can follow', () => {
    const t = toTool(ACTION())
    expect(t.name).toBe('book-a-service')
    const s = t.inputSchema as { properties: Record<string, Record<string, unknown>>; required: string[]; additionalProperties: boolean }
    expect(s.required).toEqual(['name', 'email', 'day'])
    expect(s.properties.email.format).toBe('email')
    expect(s.properties.service.enum).toEqual(['Full service', 'Puncture'])
    expect(s.properties.pickup.type).toBe('boolean')
    expect(s.properties.day.format).toBe('date')
    expect(s.additionalProperties).toBe(false)
    expect(t.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false, openWorldHint: true })
  })
  it('offers no tool for an action that would not reach the owner', () => {
    expect(toolsOf(manifestFor(false))).toEqual([])
    expect(toolsOf(manifestFor(true))).toHaveLength(1)
  })
  it('checks what is sent: required, types, choices, unknown fields, secrets', () => {
    const a = ACTION()
    expect(checkArguments(a, GOOD)).toEqual({ ok: true, fields: { name: 'Asha', email: 'asha@example.test', day: '2026-12-20', service: 'Full service', pickup: 'Yes' } })
    const bad = checkArguments(a, { name: 'A', email: 'nope', day: '20/12/2026', service: 'Polish', extra: 'x', message: '4111 1111 1111 1111' })
    expect(bad.ok).toBe(false)
    const text = (bad as { errors: string[] }).errors.join(' | ')
    expect(text).toMatch(/email/); expect(text).toMatch(/YYYY-MM-DD/); expect(text).toMatch(/one of: Full service/); expect(text).toMatch(/"extra"/); expect(text).toMatch(/card number/)
    expect((checkArguments(a, { email: 'a@b.test' }) as { errors: string[] }).errors.join()).toMatch(/"name" is required/)
    expect(checkArguments(a, 'text').ok).toBe(false)
    expect(checkArguments(a, { ...GOOD, day: '2026-02-31x' }).ok).toBe(false)
  })
  it('lets an incomplete action take extra fields, but still never secrets', () => {
    const m = buildActionManifest({ projectId: PID, name: 'x', url: 'u', connected: true, actions: extractActions({ 'a.tsx': { content: '<form><input name="email" type="email" />{xs.map(x => <input key={x} name={x} />)}</form>' } }) })
    const a = m.actions[0]
    expect(a.inputsComplete).toBe(false)
    expect(checkArguments(a, { email: 'a@b.test', Budget: '5000' })).toMatchObject({ ok: true })
    expect(checkArguments(a, { email: 'a@b.test', password: 'x' }).ok).toBe(false)
  })
})

describe('sending as an assistant', () => {
  it('delivers through the owner’s choices and says so; the entry says it came from an assistant', async () => {
    const { ctx, runs } = fakeCtx()
    const out = await submitAction(ctx, { projectId: PID, action: ACTION(), args: GOOD })
    expect(out.status).toBe('delivered')
    expect(out.message).toMatch(/not a confirmation/i)
    expect(runs).toHaveLength(1)
    expect(JSON.stringify(runs[0])).toContain(VIA_VALUE)
    expect(JSON.stringify(runs[0])).toContain(VIA_KEY)
  })
  it('a visitor cannot pretend to be a person: the assistant marker is always set by us', async () => {
    const { ctx, runs } = fakeCtx()
    await submitAction(ctx, { projectId: PID, action: { ...ACTION(), inputsComplete: false }, args: { ...GOOD, [VIA_KEY]: 'a person' } })
    expect(JSON.stringify(runs[0])).toContain(VIA_VALUE)
    expect(JSON.stringify(runs[0])).not.toContain('a person')
  })
  it('says not_connected, and sends nothing, when the owner has switched everything off since publishing', async () => {
    const { ctx, runs } = fakeCtx({ choices: {} })
    const out = await submitAction(ctx, { projectId: PID, action: ACTION(), args: GOOD })
    expect(out.status).toBe('not_connected')
    expect(runs).toEqual([])
  })
  it('says failed when every place refused, and tells the owner', async () => {
    const { ctx, told } = fakeCtx({ runFails: true })
    const out = await submitAction(ctx, { projectId: PID, action: ACTION(), args: GOOD })
    expect(out.status).toBe('failed')
    expect(told).toContain('gmail')
  })
  it('says partly_delivered when one place took it and another did not', async () => {
    const { ctx } = fakeCtx({ choices: { gmail: { on: true }, slack: { on: true } } })
    let n = 0
    ctx.run = async () => { if (n++ === 1) throw new Error('down') }
    expect((await submitAction(ctx, { projectId: PID, action: ACTION(), args: GOOD })).status).toBe('partly_delivered')
  })
  it('refuses a repeat of the same request, and keeps to the per-minute limit', async () => {
    const { ctx, runs } = fakeCtx()
    expect((await submitAction(ctx, { projectId: PID, action: ACTION(), args: GOOD })).status).toBe('delivered')
    expect((await submitAction(ctx, { projectId: PID, action: ACTION(), args: GOOD })).status).toBe('duplicate')
    expect(runs).toHaveLength(1)
    const many = fakeCtx()
    const results: string[] = []
    for (let i = 0; i <= FORM_LIMITS.perMinutePerVisitor; i++) results.push((await submitAction(many.ctx, { projectId: PID, action: ACTION(), args: { ...GOOD, name: 'N' + i } })).status)
    expect(results.at(-1)).toBe('rate_limited')
    expect(many.runs).toHaveLength(FORM_LIMITS.perMinutePerVisitor)
  })
  it('refuses bad input without sending, an unknown or unavailable action, a site that is not public, and an entry no one could answer', async () => {
    const { ctx, runs } = fakeCtx()
    expect((await submitAction(ctx, { projectId: PID, action: ACTION(), args: { name: 'A' } })).status).toBe('invalid')
    expect((await submitAction(ctx, { projectId: PID, action: undefined, args: GOOD })).status).toBe('unavailable')
    expect((await submitAction(ctx, { projectId: PID, action: ACTION(false), args: GOOD })).status).toBe('unavailable')
    expect((await submitAction(fakeCtx({ publicProject: false }).ctx, { projectId: PID, action: ACTION(), args: GOOD })).status).toBe('unavailable')
    expect(runs).toEqual([])
  })
})

describe('the endpoint protocol', () => {
  const deps = (connected = true) => ({ manifest: manifestFor(connected), call: async (name: string, args: unknown) => ({ status: 'delivered' as const, message: `sent ${name} ${JSON.stringify(args)}` }) })
  const rpc = (method: string, params?: unknown, id: number | null = 1) => ({ jsonrpc: '2.0', ...(id === null ? {} : { id }), method, params })

  it('initializes with the protocol version and the site’s rules', async () => {
    const r = await handleRpc(rpc('initialize', { protocolVersion: '2025-03-26' }), deps())
    const res = (r.body as { result: { protocolVersion: string; instructions: string; capabilities: unknown } }).result
    expect(res.protocolVersion).toBe('2025-03-26')
    expect(res.instructions).toMatch(/Never send passwords/)
    expect(((await handleRpc(rpc('initialize', { protocolVersion: '1999' }), deps())).body as { result: { protocolVersion: string } }).result.protocolVersion).toBe('2025-06-18')
  })
  it('lists tools, calls one, and refuses a tool the site does not have', async () => {
    expect(((await handleRpc(rpc('tools/list'), deps())).body as { result: { tools: { name: string }[] } }).result.tools.map(t => t.name)).toEqual(['book-a-service'])
    expect(((await handleRpc(rpc('tools/list'), deps(false))).body as { result: { tools: unknown[] } }).result.tools).toEqual([])
    const ok = (await handleRpc(rpc('tools/call', { name: 'book-a-service', arguments: { a: 1 } }), deps())).body as { result: { isError: boolean; content: { text: string }[] } }
    expect(ok.result.isError).toBe(false)
    expect(ok.result.content[0].text).toContain('book-a-service')
    expect(((await handleRpc(rpc('tools/call', { name: 'delete-everything' }), deps())).body as { error: { code: number } }).error.code).toBe(-32602)
  })
  it('flags a refusal as an error result and keeps the reasons', async () => {
    const d = { ...deps(), call: async () => ({ status: 'invalid' as const, message: 'Nothing was sent.', errors: ['"email" is required.'] }) }
    const r = (await handleRpc(rpc('tools/call', { name: 'book-a-service', arguments: {} }), d)).body as { result: { isError: boolean; content: { text: string }[] } }
    expect(r.result.isError).toBe(true)
    expect(r.result.content[0].text).toContain('"email" is required.')
  })
  it('answers ping, says nothing to a notification, and refuses odd input', async () => {
    expect((await handleRpc(rpc('ping'), deps())).body).toMatchObject({ result: {} })
    expect(await handleRpc(rpc('notifications/initialized', undefined, null), deps())).toEqual({ status: 202, body: null })
    expect(((await handleRpc(rpc('resources/list'), deps())).body as { error: { code: number } }).error.code).toBe(-32601)
    expect(((await handleRpc([rpc('ping')], deps())).body as { error: { code: number } }).error.code).toBe(-32600)
    expect(((await handleRpc('x', deps())).body as { error: { code: number } }).error.code).toBe(-32700)
    expect(((await handleRpc({ method: 'ping', id: 1 }, deps())).body as { error: { code: number } }).error.code).toBe(-32600)
  })
})

describe('the action list points assistants at the endpoint', () => {
  it('names the endpoint and lists tools only when they are really available', () => {
    expect(manifestFor(true).agent).toEqual({ protocol: 'mcp', endpoint: `https://wyberai.com/api/site-agent/${PID}`, tools: ['book-a-service'] })
    expect(manifestFor(false).agent.tools).toEqual([])
  })
})

describe('in the browser (WebMCP)', () => {
  const tools = toolsOf(manifestFor(true))
  const reply = (j: unknown) => async () => ({ json: async () => j })

  it('does nothing where the browser has no WebMCP, and for a site with no tools', () => {
    expect(registerSiteTools(undefined, tools, 'e', reply({}))).toBe(0)
    expect(registerSiteTools({ registerTool: () => {} }, [], 'e', reply({}))).toBe(0)
  })
  it('registers each tool and sends through the endpoint when it is used', async () => {
    const reg: { name: string; execute: (a: unknown) => Promise<{ content: { text: string }[]; isError: boolean }> }[] = []
    const calls: string[] = []
    const n = registerSiteTools({ registerTool: (t: unknown) => { reg.push(t as never) } }, tools, 'https://e/x', async (u, i) => { calls.push(u + ' ' + i.body); return { json: async () => ({ result: { content: [{ type: 'text', text: 'ok' }], isError: false } }) } })
    expect(n).toBe(1)
    const out = await reg[0].execute({ name: 'A' })
    expect(out).toEqual({ content: [{ type: 'text', text: 'ok' }], isError: false })
    expect(calls[0]).toContain('"method":"tools/call"')
    expect(calls[0]).toContain('book-a-service')
  })
  it('falls back to provideContext, and turns a network failure into a plain message', async () => {
    let given: { tools: { execute: (a: unknown) => Promise<{ isError: boolean; content: { text: string }[] }> }[] } | null = null
    registerSiteTools({ provideContext: (c: unknown) => { given = c as never } }, tools, 'e', async () => { throw new Error('offline') })
    const r = await given!.tools[0].execute({})
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toMatch(/contact the business/)
  })
  it('the page script behaves the same, runs only on the top page, and is safe to put in a page', async () => {
    const script = webmcpScript(PID, tools)
    expect(script).not.toContain('</script')
    const reg: { name: string; execute: (a: unknown) => Promise<{ isError: boolean }> }[] = []
    const win: Record<string, unknown> = {}; win.top = win
    const run = (nav: unknown, w: unknown) => new Function('window', 'navigator', 'fetch', script)(w, nav, async () => ({ json: async () => ({ result: { content: [], isError: false } }) }))
    run({ modelContext: { registerTool: (t: unknown) => { reg.push(t as never) } } }, win)
    expect(reg.map(t => t.name)).toEqual(['book-a-service'])
    expect((await reg[0].execute({})).isError).toBe(false)
    const inFrame = { top: {} }
    reg.length = 0
    run({ modelContext: { registerTool: (t: unknown) => { reg.push(t as never) } } }, inFrame)
    expect(reg).toEqual([])
    expect(() => run({}, win)).not.toThrow()
  })
  it('is added once, before the end of the page, and only when there are tools', () => {
    const html = '<html><body><p>x</p></body></html>'
    const once = injectWebMcp(html, PID, tools)
    expect(once).toContain(WEBMCP_MARKER)
    expect(injectWebMcp(once, PID, tools)).toBe(once)
    expect(injectWebMcp(html, PID, [])).toBe(html)
    expect(once.indexOf(WEBMCP_MARKER)).toBeLessThan(once.indexOf('</body>'))
  })
})

describe('test mode (dry run)', () => {
  it('checks a request like a real one but sends nothing and does not count as a repeat', async () => {
    const { ctx, runs } = fakeCtx()
    const a = await submitAction(ctx, { projectId: PID, action: ACTION(), args: GOOD, dryRun: true })
    expect(a.status).toBe('dry_run')
    expect(a.message).toMatch(/nothing was sent/i)
    expect(runs).toEqual([])
    expect((await submitAction(ctx, { projectId: PID, action: ACTION(), args: GOOD })).status).toBe('delivered')
    expect(runs).toHaveLength(1)
  })
  it('still refuses a bad request, and says plainly when nowhere would receive it', async () => {
    const { ctx } = fakeCtx()
    expect((await submitAction(ctx, { projectId: PID, action: ACTION(), args: { name: 'A' }, dryRun: true })).status).toBe('invalid')
    const none = fakeCtx({ choices: {} })
    expect((await submitAction(none.ctx, { projectId: PID, action: ACTION(), args: GOOD, dryRun: true })).status).toBe('not_connected')
  })
  it('has its own allowance, so testing does not use up a visitor’s', async () => {
    const { ctx } = fakeCtx()
    for (let i = 0; i < FORM_LIMITS.perMinutePerVisitor + 3; i++) expect((await submitAction(ctx, { projectId: PID, action: ACTION(), args: GOOD, dryRun: true })).status).toBe('dry_run')
    expect((await submitAction(ctx, { projectId: PID, action: ACTION(), args: GOOD })).status).toBe('delivered')
  })
  it('is asked for through the protocol with _meta.dryRun, and is not an error', async () => {
    const seen: boolean[] = []
    const deps = { manifest: manifestFor(true), call: async (_n: string, _a: unknown, o: { dryRun: boolean }) => { seen.push(o.dryRun); return { status: 'dry_run' as const, message: 'ok' } } }
    const r = (await handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'book-a-service', arguments: {}, _meta: { dryRun: true } } }, deps)).body as { result: { isError: boolean } }
    await handleRpc({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'book-a-service', arguments: {} } }, deps)
    expect(seen).toEqual([true, false])
    expect(r.result.isError).toBe(false)
  })
})
