// The agent test bench: acts as an outside assistant visiting a published site, and says, step by step, what worked and what did not.
//
// It uses only what any assistant can use: public addresses. Nothing here is a back door, so a pass means a real assistant can do it.
// It never sends a real request to the owner: the tool calls are made in test mode (dryRun), which checks everything and sends nothing.
// Pure apart from the fetcher it is given, so it is tested against fake sites and run against real ones with the same code.
import { NEVER } from '../app-connect/entry'
import { ACTION_SCHEMA, type ActionManifest } from './manifest'
import { readJsonLd } from './facts'

export type StepStatus = 'pass' | 'fail' | 'warn' | 'skip'
export interface Step {
  id: string
  title: string
  status: StepStatus
  /** What happened, in plain words. */
  detail: string
  /** What to do about it, when it did not pass. */
  fix?: string
  /** A failure here means an assistant cannot use the site at all. */
  critical?: boolean
}
export interface BenchReport {
  site: string
  ranAt: string
  steps: Step[]
  summary: { passed: number; failed: number; warnings: number; skipped: number }
  /** ready: everything passed. needs-work: it works but something should be fixed. not-ready: an assistant cannot use it. */
  verdict: 'ready' | 'needs-work' | 'not-ready'
}

export interface FetchInit { method?: string; headers?: Record<string, string>; body?: string }
export interface FetchResult { status: number; headers: { get(name: string): string | null }; text(): Promise<string> }
export type Fetcher = (url: string, init?: FetchInit) => Promise<FetchResult>

/** The only place tool calls may be sent. The action list is data written by the site, so it is not trusted to name another address. */
export const TRUSTED_ENDPOINT = 'https://wyberai.com/api/site-agent/'
const ASSISTANT_AGENTS = ['GPTBot/1.2 (+https://openai.com/gptbot)', 'ClaudeBot/1.0 (+claudebot@anthropic.com)']
const MAX_TOOLS_TESTED = 5

type Tool = { name: string; inputSchema?: { type?: string; properties?: Record<string, Record<string, unknown>>; required?: string[] } }

/** A value that should be accepted for one field. */
export function sampleValue(key: string, spec: Record<string, unknown>): string | boolean {
  if (spec.type === 'boolean') return true
  if (Array.isArray(spec.enum) && spec.enum.length) return String(spec.enum[0])
  switch (spec.format) {
    case 'email': return 'bench-test@example.test'
    case 'date': return '2030-01-15'
    case 'uri': return 'https://example.test/'
  }
  const text = `${key} ${String(spec.description ?? '')}`.toLowerCase()
  if (typeof spec.pattern === 'string') {
    if (/hh:mm/i.test(text) || spec.pattern.includes('[01]\\d|2[0-3]')) return '10:30'
    if (/\+\?\\d|\[\\d\\s/.test(spec.pattern)) return '+91 90000 00000'
    if (/\^-\?\\d/.test(spec.pattern)) return '2'
  }
  if (/yyyy-mm-ddthh/i.test(text)) return '2030-01-15T10:30'
  if (/\bname\b/.test(text)) return 'Test Person'
  return 'This is a test from the WyberAi agent test bench. Please ignore it.'
}

export async function runBench(input: { base: string; fetcher: Fetcher; now?: Date; trustedEndpoint?: string }): Promise<BenchReport> {
  const base = input.base.replace(/\/+$/, '')
  const trusted = input.trustedEndpoint ?? TRUSTED_ENDPOINT
  const get = input.fetcher
  const steps: Step[] = []
  const add = (s: Step) => { steps.push(s); return s }
  const attempt = async (id: string, title: string, critical: boolean, fn: () => Promise<Omit<Step, 'id' | 'title' | 'critical'>>) => {
    try { return add({ id, title, critical, ...(await fn()) }) }
    catch (e) { return add({ id, title, critical, status: 'fail', detail: `It could not be reached: ${e instanceof Error ? e.message : String(e)}`, fix: 'Check that the site is published and online, then run the test again.' }) }
  }
  const skip = (id: string, title: string, why: string) => add({ id, title, status: 'skip', detail: why })

  // 1. The action list.
  let manifest: ActionManifest | null = null
  const found = await attempt('actions-found', 'An assistant can find what it may do on the site', true, async () => {
    for (const path of ['/agent-actions.json', '/.well-known/agent-actions.json']) {
      const r = await get(base + path)
      if (r.status !== 200) continue
      let j: unknown
      try { j = JSON.parse(await r.text()) } catch { return { status: 'fail', detail: `${path} is not valid JSON.`, fix: 'Publish the site again.' } }
      if (!j || typeof j !== 'object' || (j as { schema?: unknown }).schema !== ACTION_SCHEMA) return { status: 'fail', detail: `${path} is not an action list this version understands.`, fix: 'Publish the site again.' }
      manifest = j as ActionManifest
      return { status: 'pass', detail: `Found the action list at ${path} with ${manifest.actions.length} action${manifest.actions.length === 1 ? '' : 's'}.` }
    }
    return { status: 'fail', detail: 'There is no action list at /agent-actions.json.', fix: 'Publish the site again. Sites published before this feature have no action list until they are republished.' }
  })
  const m = manifest as ActionManifest | null

  // 2. What is on it.
  const tools: Tool[] = []
  if (!m || found.status !== 'pass') {
    for (const [id, t] of [['actions-listed', 'The site has something an assistant can do'], ['owner-reachable', 'A request would reach the owner'], ['endpoint-trusted', 'The tool address is ours'], ['endpoint-initialize', 'The tool address answers'], ['tools-match', 'The tools match the action list'], ['sample-requests-accepted', 'A correct request is accepted'], ['missing-fields-refused', 'A request with missing details is refused'], ['bad-values-refused', 'Wrong or unsafe values are refused'], ['secrets-never-asked', 'No tool asks for passwords or card details']] as const) skip(id, t, 'Skipped: there is no action list to test.')
  } else {
    const listed = m.actions.length
    add({ id: 'actions-listed', title: 'The site has something an assistant can do', status: listed ? 'pass' : 'warn', detail: listed ? m.actions.map(a => `${a.title} (${a.kind})`).join(', ') : 'No form was found on the site, so an assistant can read it but cannot send the business anything.', ...(listed ? {} : { fix: 'Add a contact or booking form so assistants (and visitors) have a way to reach the business.' }) })

    if (!listed) {
      for (const [id, t] of [['owner-reachable', 'A request would reach the owner'], ['endpoint-trusted', 'The tool address is ours'], ['endpoint-initialize', 'The tool address answers'], ['tools-match', 'The tools match the action list'], ['sample-requests-accepted', 'A correct request is accepted'], ['missing-fields-refused', 'A request with missing details is refused'], ['bad-values-refused', 'Wrong or unsafe values are refused'], ['secrets-never-asked', 'No tool asks for passwords or card details']] as const) skip(id, t, 'Skipped: the site has nothing to send.')
    } else {
      const reachable = m.delivery?.state === 'owner-notified'
      add({ id: 'owner-reachable', title: 'A request would reach the owner', critical: true, status: reachable ? 'pass' : 'fail', detail: reachable ? 'The owner has chosen where requests go.' : 'The owner has not chosen where requests go, so assistants are told not to send anything.', ...(reachable ? {} : { fix: 'Choose where requests should go (for example your email) from Business plugins under the message box in the editor, then publish again.' }) })

      const endpoint = m.agent?.endpoint ?? ''
      const trustedOk = endpoint.startsWith(trusted)
      add({ id: 'endpoint-trusted', title: 'The tool address is ours', critical: true, status: trustedOk ? 'pass' : 'fail', detail: trustedOk ? endpoint : `The action list names ${endpoint || 'no address'} for tools.`, ...(trustedOk ? {} : { fix: 'Publish the site again.' }) })

      if (!trustedOk) {
        for (const [id, t] of [['endpoint-initialize', 'The tool address answers'], ['tools-match', 'The tools match the action list'], ['sample-requests-accepted', 'A correct request is accepted'], ['missing-fields-refused', 'A request with missing details is refused'], ['bad-values-refused', 'Wrong or unsafe values are refused'], ['secrets-never-asked', 'No tool asks for passwords or card details']] as const) skip(id, t, 'Skipped: the tool address is not trusted.')
      } else {
        let nextId = 1
        const call = async (method: string, params?: unknown) => {
          const r = await get(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, ...(params === undefined ? {} : { params }) }) })
          const text = await r.text()
          let j: { result?: Record<string, unknown>; error?: { message?: string } } = {}
          try { j = JSON.parse(text) } catch { /* reported by the caller */ }
          return { status: r.status, ...j }
        }
        const dry = async (name: string, args: unknown) => {
          const r = await call('tools/call', { name, arguments: args, _meta: { dryRun: true } })
          const sc = r.result?.structuredContent as { status?: string; errors?: string[]; message?: string } | undefined
          return { ok: r.status === 200 && !!sc, status: sc?.status ?? '', errors: sc?.errors ?? [], message: sc?.message ?? r.error?.message ?? `HTTP ${r.status}` }
        }

        const init = await attempt('endpoint-initialize', 'The tool address answers', true, async () => {
          const r = await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'wyberai-agent-test-bench', version: '1' } })
          const v = r.result?.protocolVersion
          return typeof v === 'string' ? { status: 'pass', detail: `It speaks MCP version ${v}.` } : { status: 'fail', detail: r.error?.message ?? `It answered with HTTP ${r.status} and no protocol version.`, fix: 'Publish the site again. If it keeps failing, contact support.' }
        })

        if (init.status !== 'pass') {
          for (const [id, t] of [['tools-match', 'The tools match the action list'], ['sample-requests-accepted', 'A correct request is accepted'], ['missing-fields-refused', 'A request with missing details is refused'], ['bad-values-refused', 'Wrong or unsafe values are refused'], ['secrets-never-asked', 'No tool asks for passwords or card details']] as const) skip(id, t, 'Skipped: the tool address did not answer.')
        } else {
          await attempt('tools-match', 'The tools match the action list', true, async () => {
            const r = await call('tools/list')
            const got = (r.result?.tools as Tool[] | undefined) ?? []
            tools.push(...got)
            const want = [...(m.agent?.tools ?? [])].sort().join(',')
            const have = got.map(t => t.name).sort().join(',')
            if (want !== have) return { status: 'fail', detail: `The action list names ${want || 'no tools'} but the tool address offers ${have || 'none'}.`, fix: 'Publish the site again so the two agree.' }
            const bad = got.filter(t => t.inputSchema?.type !== 'object' || (t.inputSchema.required ?? []).some(k => !(k in (t.inputSchema?.properties ?? {}))))
            if (bad.length) return { status: 'fail', detail: `The tool ${bad[0].name} has a broken input description.`, fix: 'Publish the site again.' }
            return { status: 'pass', detail: got.length ? `${got.length} tool${got.length === 1 ? '' : 's'}: ${got.map(t => t.name).join(', ')}.` : 'No tools offered, and none listed.' }
          })

          const tested = tools.slice(0, MAX_TOOLS_TESTED)
          await attempt('sample-requests-accepted', 'A correct request is accepted', true, async () => {
            if (!tested.length) return { status: 'skip', detail: 'There are no tools to try.' }
            const failures: string[] = []
            for (const t of tested) {
              const props = t.inputSchema?.properties ?? {}
              const args: Record<string, unknown> = {}
              for (const k of t.inputSchema?.required ?? []) args[k] = sampleValue(k, props[k] ?? {})
              // Also fill the contact fields: an entry no one could answer is refused, and that is right.
              for (const [k, spec] of Object.entries(props)) if (!(k in args) && (spec.format === 'email' || /e-?mail|phone|message/i.test(k))) args[k] = sampleValue(k, spec)
              const out = await dry(t.name, args)
              if (out.status !== 'dry_run') failures.push(`${t.name}: ${out.status || 'no answer'} (${[out.message, ...out.errors].filter(Boolean).join(' ')})`)
            }
            return failures.length ? { status: 'fail', detail: failures.join('; '), fix: 'Open the form in the editor and make sure its fields are ordinary text, email, phone, date or choice fields, then publish again.' } : { status: 'pass', detail: `A correct test request was accepted for ${tested.length} tool${tested.length === 1 ? '' : 's'} (nothing was sent).` }
          })

          await attempt('missing-fields-refused', 'A request with missing details is refused', false, async () => {
            const withRequired = tested.filter(t => (t.inputSchema?.required ?? []).length)
            if (!withRequired.length) return { status: 'skip', detail: 'No tool has a required field.' }
            const wrong: string[] = []
            for (const t of withRequired) { const out = await dry(t.name, {}); if (out.status !== 'invalid') wrong.push(`${t.name} answered "${out.status || 'nothing'}"`) }
            return wrong.length ? { status: 'fail', detail: wrong.join('; '), fix: 'Publish the site again.' } : { status: 'pass', detail: 'An empty request was refused with the reasons.' }
          })

          await attempt('bad-values-refused', 'Wrong or unsafe values are refused', false, async () => {
            const wrong: string[] = []
            let tried = 0
            for (const t of tested) {
              const props = t.inputSchema?.properties ?? {}
              const base0: Record<string, unknown> = {}
              for (const k of t.inputSchema?.required ?? []) base0[k] = sampleValue(k, props[k] ?? {})
              const mail = Object.entries(props).find(([, s]) => s.format === 'email')
              if (mail) { tried++; const out = await dry(t.name, { ...base0, [mail[0]]: 'not-an-email' }); if (out.status !== 'invalid') wrong.push(`${t.name} accepted a bad email`) }
              const text = Object.entries(props).find(([, s]) => s.type === 'string' && !s.format && !s.enum && !s.pattern)
              if (text) { tried++; const out = await dry(t.name, { ...base0, [text[0]]: '4111 1111 1111 1111' }); if (out.status !== 'invalid') wrong.push(`${t.name} accepted a card number`) }
            }
            if (!tried) return { status: 'skip', detail: 'No tool has an email or a text field to test.' }
            return wrong.length ? { status: 'fail', detail: wrong.join('; '), fix: 'Publish the site again. If it keeps failing, contact support: this protects your customers.' } : { status: 'pass', detail: 'A bad email and a card number were both refused.' }
          })

          await attempt('secrets-never-asked', 'No tool asks for passwords or card details', false, async () => {
            const asks = tools.flatMap(t => Object.keys(t.inputSchema?.properties ?? {}).filter(k => NEVER.test(k)).map(k => `${t.name}.${k}`))
            return asks.length ? { status: 'fail', detail: `These fields look like secrets: ${asks.join(', ')}.`, fix: 'Remove the field from the form. Assistants must never be asked for passwords, card or identity numbers.' } : { status: 'pass', detail: 'None of the fields are secrets.' }
          })
        }
      }
    }
  }

  // 3. The rest of what an assistant reads.
  await attempt('facts-found', 'The business details are written down for assistants', false, async () => {
    const r = await get(base + '/business-facts.json')
    if (r.status !== 200) return { status: 'warn', detail: 'There is no business-facts.json.', fix: 'Publish the site again (websites get one automatically).' }
    let f: { schema?: string; missing?: string[]; problems?: string[] }
    try { f = JSON.parse(await r.text()) } catch { return { status: 'warn', detail: 'business-facts.json is not valid JSON.', fix: 'Publish the site again.' } }
    const missing = f.missing ?? []
    const problems = f.problems ?? []
    if (!missing.length && !problems.length) return { status: 'pass', detail: 'Name, contact, address, hours and prices were all found on the page.' }
    return { status: 'warn', detail: [missing.length ? `Not found on the page: ${missing.join(', ')}.` : '', ...problems].filter(Boolean).join(' '), fix: 'Write these out as plain text on the page (for example in the footer or a Contact section) so people and assistants can find them.' }
  })

  let pageHtml = ''
  await attempt('page-readable', 'Assistants that read pages are not turned away', false, async () => {
    const results: number[] = []
    for (const ua of ASSISTANT_AGENTS) {
      const r = await get(base + '/', { headers: { 'User-Agent': ua, Accept: 'text/html' } })
      results.push(r.status)
      if (r.status === 200 && !pageHtml) pageHtml = await r.text()
    }
    return results.every(s => s === 200) ? { status: 'pass', detail: 'The page opens for assistant browsers.' } : { status: 'fail', detail: `The page answered ${results.join(' and ')} to assistant browsers.`, fix: 'Check that nothing (a firewall or a bot-blocking setting) is turning assistants away.' }
  })

  await attempt('structured-data', 'The page carries valid structured data', false, async () => {
    if (!pageHtml) return { status: 'skip', detail: 'The page could not be read.' }
    const { nodes, invalid } = readJsonLd(pageHtml)
    const good = nodes.find(n => n['@context'] && n['@type'])
    if (good && !invalid) return { status: 'pass', detail: `Found ${String(Array.isArray(good['@type']) ? good['@type'][0] : good['@type'])} data.` }
    return { status: 'warn', detail: invalid ? 'A structured-data block on the page is not valid JSON.' : 'The page has no structured data an assistant can read.', fix: 'Publish the site again: it adds structured data from what the page says.' }
  })

  await attempt('llms-txt', 'A plain-text summary exists for assistants', false, async () => {
    const r = await get(base + '/llms.txt')
    return r.status === 200 ? { status: 'pass', detail: 'llms.txt is there.' } : { status: 'warn', detail: 'There is no llms.txt. This is a small extra and few assistants read it.', fix: 'Publish the site again (websites get one automatically).' }
  })

  if (m?.agent?.endpoint?.startsWith(trusted)) {
    await attempt('cors-open', 'Assistants in a browser are allowed to call the tools', false, async () => {
      const r = await get(m.agent.endpoint, { method: 'OPTIONS', headers: { Origin: 'https://assistant.example', 'Access-Control-Request-Method': 'POST' } })
      return r.status === 204 && r.headers.get('access-control-allow-origin') === '*' ? { status: 'pass', detail: 'The preflight check is answered.' } : { status: 'warn', detail: `The preflight check answered HTTP ${r.status}.`, fix: 'Contact support: browser assistants cannot call the tools.' }
    })
  }

  const count = (s: StepStatus) => steps.filter(x => x.status === s).length
  const summary = { passed: count('pass'), failed: count('fail'), warnings: count('warn'), skipped: count('skip') }
  const verdict: BenchReport['verdict'] = steps.some(s => s.status === 'fail' && s.critical) ? 'not-ready' : summary.failed || summary.warnings ? 'needs-work' : 'ready'
  return { site: base, ranAt: (input.now ?? new Date()).toISOString(), steps, summary, verdict }
}

const MARK: Record<StepStatus, string> = { pass: 'PASS', fail: 'FAIL', warn: 'WARN', skip: 'SKIP' }
const VERDICT: Record<BenchReport['verdict'], string> = {
  ready: 'Ready: an assistant can find the site, read it and send a request.',
  'needs-work': 'Works, with things to fix.',
  'not-ready': 'Not ready: an assistant cannot use the site yet.',
}

/** The report as plain text, for a screen, an email or a log. */
export function benchToText(r: BenchReport): string {
  const lines = [`Agent test of ${r.site}`, VERDICT[r.verdict], `${r.summary.passed} passed, ${r.summary.failed} failed, ${r.summary.warnings} to improve, ${r.summary.skipped} skipped. Nothing was sent to the business owner.`, '']
  for (const s of r.steps) {
    lines.push(`${MARK[s.status]}  ${s.title}`, `      ${s.detail}`)
    if (s.fix && (s.status === 'fail' || s.status === 'warn')) lines.push(`      To fix: ${s.fix}`)
  }
  return lines.join('\n') + '\n'
}
