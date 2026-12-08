// Proves a key works before it is saved: one harmless read, from our server, with the key the person pasted. A key the service refuses is never
// stored. For services with nothing safe to read (a webhook, an API with no test path) the answer is "untested", and we say so.

import { listModels } from '../own-model'
import type { Service } from './catalog'

export type Check = { status: 'yes' | 'no' | 'unknown' | 'untested'; models?: string[] }

const chatLike = (id: string) => !/embed|whisper|tts|dall-?e|image|moderation|audio|realtime|transcri|rerank|guard/i.test(id)

export async function testService(s: Service, secrets: Record<string, string>, fetchImpl: typeof fetch = fetch): Promise<Check> {
  if (s.kind === 'webhook') {
    // Nothing is sent: a webhook starts someone's workflow. Only the address is checked.
    try {
      const u = new URL(secrets[s.secrets[0].name] ?? '')
      if (u.protocol !== 'https:' || u.username || u.password) return { status: 'no' }
      if (s.baseUrl && u.origin !== new URL(s.baseUrl).origin) return { status: 'no' }
      return { status: 'untested' }
    } catch { return { status: 'no' } }
  }
  if (s.kind === 'ai') {
    const key = secrets[s.secrets[0]?.name] ?? ''
    const provider = s.id === 'gemini' ? 'google' : s.group === 'Any API' ? 'custom' : s.id
    const listed = await listModels({ provider: provider as never, key, baseUrl: s.group === 'Any API' ? s.baseUrl : undefined }, fetchImpl)
    return { status: listed.status, models: listed.models.filter(chatLike) }
  }
  if (!s.test && s.id !== 'twilio') return { status: 'untested' }
  const path = s.id === 'twilio' ? `/Accounts/${encodeURIComponent(secrets.TWILIO_ACCOUNT_SID ?? '')}.json` : s.test!.path
  const url = new URL(s.baseUrl + path)
  const headers: Record<string, string> = { Accept: 'application/json', ...(s.headers ?? {}) }
  const first = secrets[s.secrets[0]?.name] ?? ''
  if (s.auth.kind === 'bearer') headers.Authorization = `Bearer ${first}`
  else if (s.auth.kind === 'header' && s.auth.name) headers[s.auth.name] = first
  else if (s.auth.kind === 'query' && s.auth.name) url.searchParams.set(s.auth.name, first)
  else if (s.auth.kind === 'basic') headers.Authorization = 'Basic ' + Buffer.from(s.secrets.length > 1 ? `${first}:${secrets[s.secrets[1].name] ?? ''}` : first).toString('base64')
  try {
    const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(10_000), redirect: 'error' })
    if (res.ok) return { status: 'yes' }
    if (res.status === 401 || res.status === 403) return { status: 'no' }
    // Resend answers a wrong key with 400 "API key is invalid": that is a refusal, not a service we could not reach.
    if (res.status === 400 && /api key is invalid|invalid api key/i.test(await res.text().catch(() => ''))) return { status: 'no' }
    return { status: 'unknown' }
  } catch { return { status: 'unknown' } }
}
