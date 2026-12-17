// Writes the files for one integration. The server function is the same code every time, with the service's facts passed in as data, so there is
// no AI-written call to get wrong. It runs on the project's own server (a Vercel function in the project's api/ folder), reads the key from an
// environment variable, and only forwards to the address and paths the service was set up for. The app calls it through a small typed client.

import { slugName, type Service } from './catalog'

const pascal = (id: string) => id.split('-').map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('')
const camel = (id: string) => { const p = pascal(id); return p.charAt(0).toLowerCase() + p.slice(1) }

export const serverPath = (s: Service) => `api/integrations/${slugName(s.id)}.ts`
export const clientPath = (s: Service) => `src/lib/integrations/${slugName(s.id)}.ts`
export const docPath = (s: Service) => `docs/integrations/${slugName(s.id)}.md`

export interface GeneratedFile { path: string; content: string }

/** The vault name that holds the chosen model for an AI integration. */
export const modelEnvName = (s: Service): string => `${(s.secrets[0]?.name ?? s.id.toUpperCase()).replace(/_API_KEY$|_KEY$/, '')}_MODEL`

/** What the server function needs, as plain data. Nothing secret. */
function configOf(s: Service, model?: string) {
  return {
    id: s.id, kind: s.kind, baseUrl: s.baseUrl, auth: s.auth, headers: s.headers ?? {}, env: s.secrets.map(x => x.name),
    allow: s.allow, methods: s.methods, aiStyle: s.aiStyle ?? null, modelEnv: s.kind === 'ai' ? modelEnvName(s) : null, defaultModel: model ?? null,
  }
}

const SERVER_BODY = `
const hits = new Map<string, number[]>()
function limited(who: string): boolean {
  const now = Date.now()
  const recent = (hits.get(who) ?? []).filter(t => now - t < 60_000)
  recent.push(now)
  hits.set(who, recent)
  return recent.length > 30
}

function fail(res: any, status: number, error: string) { return res.status(status).json({ ok: false, error }) }

function secret(i: number): string { return process.env[CONFIG.env[i]] ?? '' }

function applyAuth(url: URL, headers: Record<string, string>) {
  const a = CONFIG.auth
  if (a.kind === 'bearer') headers['Authorization'] = 'Bearer ' + secret(0)
  else if (a.kind === 'header' && a.name) headers[a.name] = secret(0)
  else if (a.kind === 'query' && a.name) url.searchParams.set(a.name, secret(0))
  else if (a.kind === 'basic') {
    const pair = CONFIG.env.length > 1 ? secret(0) + ':' + secret(1) : secret(0)
    headers['Authorization'] = 'Basic ' + Buffer.from(pair).toString('base64')
  }
}

function cleanPath(raw: unknown): string | null {
  const p = typeof raw === 'string' ? raw : ''
  if (!p.startsWith('/') || p.length > 300 || /\\.\\.|\\/\\/|[\\\\?#\\s\\u0000-\\u001f]/.test(p) || p.includes('://')) return null
  if (CONFIG.allow.length && !CONFIG.allow.some(a => p.startsWith(a))) return null
  return p
}

async function forward(url: URL, method: string, headers: Record<string, string>, body?: unknown) {
  const upstream = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(25_000) })
  const text = (await upstream.text()).slice(0, 1_000_000)
  let data: unknown = text
  try { data = JSON.parse(text) } catch { /* not JSON: send the text */ }
  return { status: upstream.status, ok: upstream.ok, data }
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return fail(res, 405, 'Use POST.')
  // Only this site's own pages may call it.
  const origin = req.headers?.origin
  if (origin) { try { if (new URL(origin).host !== req.headers.host) return fail(res, 403, 'Not allowed from here.') } catch { return fail(res, 403, 'Not allowed from here.') } }
  const who = String(req.headers?.['x-forwarded-for'] ?? 'unknown').split(',')[0].trim()
  if (limited(who)) return fail(res, 429, 'Too many calls. Wait a moment.')
  if (CONFIG.env.length && CONFIG.auth.kind !== 'none' && !secret(0)) return fail(res, 500, 'The key for this integration is not set on the server.')
  // This function has no sign-in of its own: whoever can reach the site can call it. For services that read or send with your key, that is off until
  // you say otherwise. Add your own sign-in check here, or set the variable named below to "yes" if anyone really may.
  if (CONFIG.kind === 'rest' && CONFIG.env.length && process.env[CONFIG.env[0] + '_ALLOW_VISITORS'] !== 'yes') return fail(res, 403, 'This service is closed to visitors. Set ' + CONFIG.env[0] + '_ALLOW_VISITORS=yes on your server, or add your own sign-in check first.')
  let body: any = req.body
  if (typeof body === 'string') { try { body = JSON.parse(body) } catch { return fail(res, 400, 'Send JSON.') } }
  body = body && typeof body === 'object' ? body : {}

  try {
    if (CONFIG.kind === 'webhook') {
      const target = secret(0)
      let u: URL
      try { u = new URL(target) } catch { return fail(res, 500, 'The webhook address is not set.') }
      if (u.protocol !== 'https:') return fail(res, 500, 'The webhook address must be https.')
      if (CONFIG.baseUrl && u.origin !== new URL(CONFIG.baseUrl).origin) return fail(res, 500, 'The webhook address is not the expected service.')
      const r = await forward(u, 'POST', { 'Content-Type': 'application/json' }, body.payload ?? {})
      return res.status(r.ok ? 200 : 502).json({ ok: r.ok, status: r.status })
    }

    if (CONFIG.kind === 'ai') {
      const model = String(body.model || process.env[CONFIG.modelEnv ?? ''] || CONFIG.defaultModel || '')
      if (!model) return fail(res, 400, 'Choose a model.')
      const messages = Array.isArray(body.messages) ? body.messages.slice(-40).map((m: any) => ({ role: m?.role === 'assistant' ? 'assistant' : 'user', content: String(m?.content ?? '').slice(0, 20000) })) : []
      if (!messages.length) return fail(res, 400, 'Send at least one message.')
      const max = Math.min(Math.max(Number(body.maxTokens) || 1024, 1), 8000)
      const headers: Record<string, string> = { 'Content-Type': 'application/json', ...CONFIG.headers }
      if (CONFIG.aiStyle === 'anthropic') {
        const url = new URL(CONFIG.baseUrl + '/messages'); applyAuth(url, headers)
        const r = await forward(url, 'POST', headers, { model, max_tokens: max, ...(body.system ? { system: String(body.system).slice(0, 20000) } : {}), messages })
        const d: any = r.data
        if (!r.ok) return res.status(502).json({ ok: false, status: r.status, error: String(d?.error?.message ?? 'The AI service refused the request.') })
        return res.status(200).json({ ok: true, text: (d?.content ?? []).map((b: any) => b?.text ?? '').join('') })
      }
      const url = new URL(CONFIG.baseUrl + '/chat/completions'); applyAuth(url, headers)
      const all = body.system ? [{ role: 'system', content: String(body.system).slice(0, 20000) }, ...messages] : messages
      const r = await forward(url, 'POST', headers, { model, messages: all, max_tokens: max })
      const d: any = r.data
      if (!r.ok) return res.status(502).json({ ok: false, status: r.status, error: String(d?.error?.message ?? 'The AI service refused the request.') })
      return res.status(200).json({ ok: true, text: String(d?.choices?.[0]?.message?.content ?? '') })
    }

    const method = String(body.method ?? 'GET').toUpperCase()
    if (!CONFIG.methods.includes(method as never)) return fail(res, 405, 'That kind of call is not allowed here.')
    const path = cleanPath(body.path)
    if (!path) return fail(res, 400, 'That path is not allowed here.')
    const url = new URL(CONFIG.baseUrl + path)
    if (url.origin !== new URL(CONFIG.baseUrl).origin) return fail(res, 400, 'That path is not allowed here.')
    const query = body.query && typeof body.query === 'object' ? Object.entries(body.query as Record<string, unknown>).slice(0, 20) : []
    for (const [k, v] of query) url.searchParams.set(String(k).slice(0, 60), String(v).slice(0, 500))
    const headers: Record<string, string> = { Accept: 'application/json', ...(body.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...CONFIG.headers }
    applyAuth(url, headers)
    const r = await forward(url, method, headers, method === 'GET' ? undefined : body.body)
    return res.status(200).json({ ok: r.ok, status: r.status, data: r.data })
  } catch (e: any) {
    // Never echo the request: it carries the key.
    return fail(res, 502, e?.name === 'TimeoutError' ? 'The service took too long to answer.' : 'Could not reach the service.')
  }
}
`

export function serverFile(s: Service, model?: string): GeneratedFile {
  const header = `// Generated by WyberAi: one-touch integration "${s.name}". This runs on your server, so the key stays here and never reaches the browser.\n` +
    `// It only talks to ${s.baseUrl || 'the address you saved'} and only the paths below. Change what the app asks for in ${clientPath(s)}, not here.\n`
  return { path: serverPath(s), content: `${header}const CONFIG = ${JSON.stringify(configOf(s, model), null, 2)} as const\n${SERVER_BODY}` }
}

export function clientFile(s: Service): GeneratedFile {
  const P = pascal(slugName(s.id))
  const url = `/api/integrations/${slugName(s.id)}`
  const post = `async function post(body: unknown) {
  const res = await fetch('${url}', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return res.json().catch(() => ({ ok: false, error: 'No answer from the server.' }))
}
`
  let body: string
  if (s.kind === 'ai') {
    body = `${post}
export interface ChatMessage { role: 'user' | 'assistant'; content: string }

/** Ask ${s.name} a question. Returns the answer text. The model comes from your settings unless you pass one. */
export async function ask${P}(messages: ChatMessage[] | string, options: { model?: string; system?: string; maxTokens?: number } = {}): Promise<string> {
  const list: ChatMessage[] = typeof messages === 'string' ? [{ role: 'user', content: messages }] : messages
  const r = await post({ messages: list, ...options })
  if (!r.ok) throw new Error(r.error || 'The AI did not answer.')
  return r.text as string
}
`
  } else if (s.kind === 'webhook') {
    body = `${post}
/** Send a message to ${s.name}. The payload is any JSON your workflow expects. */
export async function send${P}(payload: Record<string, unknown>): Promise<boolean> {
  const r = await post({ payload })
  return !!r.ok
}
`
  } else {
    body = `${post}
export type Call = { method?: ${s.methods.map(m => `'${m}'`).join(' | ')}; query?: Record<string, string | number>; body?: unknown }

/** Call ${s.name}. The path is under ${s.baseUrl}, for example "${s.allow[0] ?? '/'}". See ${s.docs}. */
export async function call${P}(path: string, options: Call = {}): Promise<{ ok: boolean; status: number; data: unknown }> {
  const r = await post({ path, ...options })
  if (r.error) throw new Error(r.error)
  return r as { ok: boolean; status: number; data: unknown }
}
`
  }
  return { path: clientPath(s), content: `// Generated by WyberAi. Use this from your app. It calls ${url} on your server, which holds the key.\n${body}` }
}

export function docFile(s: Service, model?: string): GeneratedFile {
  const P = pascal(slugName(s.id))
  const use = s.kind === 'ai' ? `import { ask${P} } from '../../src/lib/integrations/${slugName(s.id)}'\nconst answer = await ask${P}('Say hello in one short sentence.')`
    : s.kind === 'webhook' ? `import { send${P} } from '../../src/lib/integrations/${slugName(s.id)}'\nawait send${P}({ text: 'A new order arrived' })`
    : `import { call${P} } from '../../src/lib/integrations/${slugName(s.id)}'\nconst r = await call${P}('${(s.test?.path ?? s.allow[0] ?? '/').split('?')[0]}')`
  return { path: docPath(s), content: [
    `# ${s.name}`, '', `${s.does}`, '',
    '## How your app uses it', '', '```ts', use, '```', '',
    '## Where the key is', '', `The key is saved in your WyberAi vault as ${s.secrets.length ? s.secrets.map(x => '`' + x.name + '`').join(' and ') : 'nothing (no key needed)'} and is given to your server function when you deploy. It is never in the code the browser receives.`,
    ...(s.kind === 'ai' ? ['', `The model is ${model ? '`' + model + '`' : 'chosen when you connect'}; change it by saving \`${configOf(s).modelEnv}\` in your vault, or pass \`model\` in the call.`] : []), '',
    '## What the server function allows', '', s.kind === 'webhook' ? '- Posting JSON to the webhook address you saved, and nothing else.' : `- Address: ${s.baseUrl}`,
    ...(s.allow.length ? [`- Paths starting with: ${s.allow.join(', ')}`] : []), `- Calls: ${s.methods.join(', ')}`, '- At most 30 calls a minute from one visitor, 25 seconds per call, answers up to 1 MB.', '',
    `More: ${s.docs}`, '',
  ].join('\n') }
}

/** All three files for one integration. */
export function integrationFiles(s: Service, model?: string): GeneratedFile[] {
  return [serverFile(s, model), clientFile(s), docFile(s, model)]
}
