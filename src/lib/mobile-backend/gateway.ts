// The integration gateway for phone apps. A phone app cannot run a server function of its own and must never hold a key, so it asks this gateway
// ("call service X with this payload") and the gateway uses the key the project's owner saved in their vault. It only forwards to the address
// and paths the service was set up for (the same rules as the generated server function for web apps).
import { customService, serviceById, validateCustom, type CustomApi, type Service } from '../integrations/catalog'

export interface Connected { id: string; model?: string; custom?: CustomApi; /** The owner's explicit choice to let anyone with an account in the app use a service that reads or sends on their behalf. */ openToAppUsers?: boolean }

/** What the project says it connected, from its mobile-integrations.json file. */
export function connectedServices(files: Record<string, unknown> | null | undefined): Connected[] {
  const f = files?.['mobile-integrations.json']
  const raw = typeof f === 'string' ? f : (f as { content?: string } | undefined)?.content
  if (!raw) return []
  try {
    const j = JSON.parse(raw) as { services?: Connected[] }
    return Array.isArray(j.services) ? j.services.filter(s => s && typeof s.id === 'string').slice(0, 30) : []
  } catch { return [] }
}

export function addConnected(files: Record<string, unknown>, c: Connected): string {
  const list = connectedServices(files).filter(s => s.id !== c.id)
  list.push(c)
  return JSON.stringify({ services: list }, null, 2) + '\n'
}

export function resolveService(c: Connected): Service | null {
  if (c.id === 'custom' || c.custom) {
    if (!c.custom || validateCustom(c.custom).length) return null
    return customService(c.custom)
  }
  return serviceById(c.id) ?? null
}

type Fetcher = (url: URL, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ status: number; ok: boolean; text: string }>
const realFetch: Fetcher = async (url, init) => {
  const r = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(25_000) })
  return { status: r.status, ok: r.ok, text: (await r.text()).slice(0, 1_000_000) }
}
const parse = (t: string): unknown => { try { return JSON.parse(t) } catch { return t } }

function applyAuth(s: Service, url: URL, headers: Record<string, string>, secrets: string[]) {
  const a = s.auth
  if (a.kind === 'bearer') headers['Authorization'] = 'Bearer ' + secrets[0]
  else if (a.kind === 'header' && a.name) headers[a.name] = secrets[0]
  else if (a.kind === 'query' && a.name) url.searchParams.set(a.name, secrets[0])
  else if (a.kind === 'basic') headers['Authorization'] = 'Basic ' + Buffer.from(secrets.length > 1 ? secrets[0] + ':' + secrets[1] : secrets[0]).toString('base64')
}

export function cleanPath(s: Service, raw: unknown): string | null {
  const p = typeof raw === 'string' ? raw : ''
  if (!p.startsWith('/') || p.length > 300 || /\.\.|\/\/|[\\?#\s\u0000-\u001f]/.test(p) || p.includes('://')) return null
  if (s.allow.length && !s.allow.some(a => p.startsWith(a))) return null
  return p
}

export type GatewayResult = { status: number; body: Record<string, unknown> }

/** Runs one call. `secrets` are the values in the order the service names them; they are never put in the answer. */
export async function callConnected(s: Service, secrets: string[], model: string | undefined, input: Record<string, unknown>, fetcher: Fetcher = realFetch): Promise<GatewayResult> {
  const fail = (status: number, error: string): GatewayResult => ({ status, body: { ok: false, error } })
  if (s.secrets.length && s.auth.kind !== 'none' && !secrets[0]) return fail(500, 'The key for this service is not saved.')
  try {
    if (s.kind === 'webhook') {
      let u: URL
      try { u = new URL(secrets[0]) } catch { return fail(500, 'The webhook address is not set.') }
      if (u.protocol !== 'https:') return fail(500, 'The webhook address must be https.')
      if (s.baseUrl && u.origin !== new URL(s.baseUrl).origin) return fail(500, 'The webhook address is not the expected service.')
      const r = await fetcher(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input.payload ?? {}) })
      return { status: r.ok ? 200 : 502, body: { ok: r.ok, status: r.status } }
    }
    if (s.kind === 'ai') {
      const m = String(input.model || model || '')
      if (!m) return fail(400, 'Choose a model.')
      const messages = Array.isArray(input.messages) ? input.messages.slice(-40).map((x: { role?: string; content?: unknown }) => ({ role: x?.role === 'assistant' ? 'assistant' : 'user', content: String(x?.content ?? '').slice(0, 20000) })) : []
      if (!messages.length) return fail(400, 'Send at least one message.')
      const max = Math.min(Math.max(Number(input.maxTokens) || 1024, 1), 8000)
      const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(s.headers ?? {}) }
      if (s.aiStyle === 'anthropic') {
        const url = new URL(s.baseUrl + '/messages'); applyAuth(s, url, headers, secrets)
        const r = await fetcher(url, { method: 'POST', headers, body: JSON.stringify({ model: m, max_tokens: max, ...(input.system ? { system: String(input.system).slice(0, 20000) } : {}), messages }) })
        const d = parse(r.text) as { content?: { text?: string }[]; error?: { message?: string } }
        if (!r.ok) return { status: 502, body: { ok: false, error: String(d?.error?.message ?? 'The AI service refused the request.') } }
        return { status: 200, body: { ok: true, text: (d?.content ?? []).map(b => b?.text ?? '').join('') } }
      }
      const url = new URL(s.baseUrl + '/chat/completions'); applyAuth(s, url, headers, secrets)
      const all = input.system ? [{ role: 'system', content: String(input.system).slice(0, 20000) }, ...messages] : messages
      const r = await fetcher(url, { method: 'POST', headers, body: JSON.stringify({ model: m, messages: all, max_tokens: max }) })
      const d = parse(r.text) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } }
      if (!r.ok) return { status: 502, body: { ok: false, error: String(d?.error?.message ?? 'The AI service refused the request.') } }
      return { status: 200, body: { ok: true, text: String(d?.choices?.[0]?.message?.content ?? '') } }
    }
    const method = String(input.method ?? 'GET').toUpperCase()
    if (!s.methods.includes(method as never)) return fail(405, 'That kind of call is not allowed here.')
    const path = cleanPath(s, input.path)
    if (!path) return fail(400, 'That path is not allowed here.')
    const url = new URL(s.baseUrl + path)
    if (url.origin !== new URL(s.baseUrl).origin) return fail(400, 'That path is not allowed here.')
    const q = input.query && typeof input.query === 'object' ? Object.entries(input.query as Record<string, unknown>).slice(0, 20) : []
    for (const [k, v] of q) url.searchParams.set(String(k).slice(0, 60), String(v).slice(0, 500))
    const headers: Record<string, string> = { Accept: 'application/json', ...(input.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(s.headers ?? {}) }
    applyAuth(s, url, headers, secrets)
    const r = await fetcher(url, { method, headers, body: method === 'GET' || input.body === undefined ? undefined : JSON.stringify(input.body) })
    return { status: 200, body: { ok: r.ok, status: r.status, data: parse(r.text) } }
  } catch (e) {
    // Never echo the request: it carries the key.
    return fail(502, (e as Error)?.name === 'TimeoutError' ? 'The service took too long to answer.' : 'Could not reach the service.')
  }
}
