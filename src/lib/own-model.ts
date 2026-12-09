// Which AI a person has chosen to build on when they bring their own key: the provider, their key and the model.
// Stored encrypted as one small JSON value in the same column the plain Claude key already used, so no new database
// column is needed; a plain key saved earlier still reads as "Claude, default model". Server only.

import { decrypt, encrypt } from './secrets-crypto'
import { looksLikeAnthropicKey } from './own-key'

export type ProviderId = 'anthropic' | 'openai' | 'google' | 'deepseek' | 'mistral' | 'xai' | 'groq' | 'openrouter' | 'bedrock' | 'custom'

export interface Provider {
  id: ProviderId
  label: string
  /** Where requests go. Empty for Claude (the Anthropic library knows it) and for "custom" (the person supplies it). */
  baseUrl: string
  /** OpenAI itself wants `max_completion_tokens`; the others still use `max_tokens`. */
  tokensParam: 'max_tokens' | 'max_completion_tokens'
  keyHint: string
}

export const PROVIDERS: Provider[] = [
  { id: 'anthropic', label: 'Claude (Anthropic)', baseUrl: '', tokensParam: 'max_tokens', keyHint: 'sk-ant-…' },
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', tokensParam: 'max_completion_tokens', keyHint: 'sk-…' },
  { id: 'google', label: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', tokensParam: 'max_tokens', keyHint: 'AIza…' },
  { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com', tokensParam: 'max_tokens', keyHint: 'sk-…' },
  { id: 'mistral', label: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', tokensParam: 'max_tokens', keyHint: '' },
  { id: 'xai', label: 'xAI (Grok)', baseUrl: 'https://api.x.ai/v1', tokensParam: 'max_tokens', keyHint: 'xai-…' },
  { id: 'groq', label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', tokensParam: 'max_tokens', keyHint: 'gsk_…' },
  { id: 'openrouter', label: 'OpenRouter (hundreds of models)', baseUrl: 'https://openrouter.ai/api/v1', tokensParam: 'max_tokens', keyHint: 'sk-or-…' },
  { id: 'bedrock', label: 'Amazon Bedrock (Ergo, Nova and more)', baseUrl: '', tokensParam: 'max_tokens', keyHint: 'Bedrock API key' },
  { id: 'custom', label: 'Other (OpenAI-compatible address)', baseUrl: '', tokensParam: 'max_tokens', keyHint: '' },
]

export const providerById = (id: string): Provider | undefined => PROVIDERS.find(p => p.id === id)

export interface OwnModel {
  provider: ProviderId
  key: string
  /** Empty means "our default for Claude"; every other provider must name a model. */
  model: string
  /** Only for provider "custom". */
  baseUrl?: string
  /** Paused by the person: kept saved, but builds use WyberAi credits until they resume it. */
  paused?: boolean
}

/** The address requests go to, or null when the provider needs none (Claude) or the custom one is not usable. */
export function endpointFor(m: Pick<OwnModel, 'provider' | 'baseUrl'>): string | null {
  const p = providerById(m.provider)
  if (!p || p.id === 'anthropic') return null
  const raw = (p.id === 'custom' || p.id === 'bedrock' ? m.baseUrl ?? '' : p.baseUrl).trim().replace(/\/+$/, '')
  if (p.id === 'bedrock') return isBedrockUrl(raw) ? raw : null
  return p.id === 'custom' ? (isSafeBaseUrl(raw) ? raw : null) : raw
}

/** Amazon Bedrock's OpenAI-compatible address for a region, for example https://bedrock-mantle.us-east-1.api.aws/v1. */
export function isBedrockUrl(raw: string): boolean {
  if (!isSafeBaseUrl(raw)) return false
  const host = new URL(raw).hostname.toLowerCase()
  return /^bedrock-(mantle|runtime)\.[a-z0-9-]+\.(api\.aws|amazonaws\.com)$/.test(host)
}

export const BEDROCK_DEFAULT_URL = 'https://bedrock-mantle.us-east-1.api.aws/v1'

/**
 * A custom address is called from our servers, so it must be a public https address: never this machine, a private
 * network, a cloud metadata address or one carrying a password.
 */
export function isSafeBaseUrl(raw: string): boolean {
  let u: URL
  try { u = new URL(raw) } catch { return false }
  if (u.protocol !== 'https:' || u.username || u.password || u.port && u.port !== '443') return false
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (!host.includes('.') && !host.includes(':')) return false
  if (host === 'localhost' || /\.(localhost|local|internal|lan|home|corp|intranet)$/.test(host)) return false
  if (host.includes(':')) return false // no raw IPv6 addresses
  const ip = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (ip) {
    const [a, b] = [Number(ip[1]), Number(ip[2])]
    if (a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) return false
  } else if (/^\d+$/.test(host.replace(/\./g, '')) || /^0x/i.test(host)) {
    return false // numeric tricks such as 2130706433
  }
  return true
}

export function looksLikeKeyFor(provider: ProviderId, key: string): boolean {
  if (provider === 'anthropic') return looksLikeAnthropicKey(key)
  return /^[A-Za-z0-9_\-.:]{16,400}$/.test(key)
}

export const looksLikeModelId = (m: string): boolean => /^[A-Za-z0-9][A-Za-z0-9_\-.:/@]{0,119}$/.test(m)

export const encodeOwnModel = (m: OwnModel): string => encrypt(JSON.stringify({ v: 1, provider: m.provider, key: m.key, model: m.model, baseUrl: m.baseUrl ?? '', paused: m.paused === true }))

/** Reads a stored value: the JSON form, or a plain Claude key saved before models could be chosen. Null if unreadable. */
export function decodeOwnModel(stored: string): OwnModel | null {
  let plain: string
  try { plain = decrypt(stored) } catch { return null }
  if (!plain.startsWith('{')) return { provider: 'anthropic', key: plain, model: '' }
  try {
    const j = JSON.parse(plain)
    if (!providerById(j.provider) || typeof j.key !== 'string' || !j.key) return null
    return { provider: j.provider, key: j.key, model: String(j.model ?? ''), baseUrl: j.baseUrl ? String(j.baseUrl) : undefined, ...(j.paused === true ? { paused: true } : {}) }
  } catch { return null }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any }

export async function saveOwnModel(db: Db, userId: string, m: OwnModel): Promise<boolean> {
  const { error } = await db.from('user_ai_keys').upsert(
    { user_id: userId, anthropic_key_encrypted: encodeOwnModel(m), hint: `…${m.key.slice(-4)}`, updated_at: new Date().toISOString() },
    { onConflict: 'user_id' },
  )
  return !error
}

/** The saved choice, or null. Always null while the feature is switched off, and null while the person has paused it (builds then use credits). */
export async function loadOwnModel(db: Db, userId: string, enabled: boolean, includePaused = false): Promise<OwnModel | null> {
  if (!enabled || !userId) return null
  const { data } = await db.from('user_ai_keys').select('anthropic_key_encrypted').eq('user_id', userId).maybeSingle()
  const m = data?.anthropic_key_encrypted ? decodeOwnModel(data.anthropic_key_encrypted) : null
  return m && m.paused && !includePaused ? null : m
}

import { judgeRefusal } from './key-judge'

export interface ModelList { status: 'yes' | 'no' | 'limited' | 'unknown'; models: string[] }

/** Asks the provider for its models with the person's key. This also proves the key works, and costs nothing. */
export async function listModels(m: Pick<OwnModel, 'provider' | 'key' | 'baseUrl'>, fetchImpl: typeof fetch = fetch): Promise<ModelList> {
  const isClaude = m.provider === 'anthropic'
  const base = isClaude ? 'https://api.anthropic.com/v1' : endpointFor(m)
  if (!base) return { status: 'unknown', models: [] }
  const url = isClaude ? `${base}/models?limit=100` : `${base}/models`
  const headers: Record<string, string> = isClaude ? { 'x-api-key': m.key, 'anthropic-version': '2023-06-01' } : { Authorization: `Bearer ${m.key}` }
  try {
    // OpenRouter lists its models to anyone, so the list proves nothing about a key. Its key address does.
    if (m.provider === 'openrouter') {
      const own = await fetchImpl(`${base}/key`, { headers, signal: AbortSignal.timeout(10_000), redirect: 'error' })
      if (!own.ok) return { status: judgeRefusal(own.status, await own.text().catch(() => '')), models: [] }
    }
    const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(10_000), redirect: 'error' })
    // Google answers a wrong key with 400 ("API key not valid"), not 401. A restricted key that may not list models is 'limited': it is saved, and the model is typed in.
    if (res.status === 400 && !isClaude) return { status: 'no', models: [] }
    if (!res.ok) return { status: judgeRefusal(res.status, await res.text().catch(() => '')), models: [] }
    const j = await res.json().catch(() => ({}))
    const rows: Array<{ id?: unknown; name?: unknown }> = Array.isArray(j?.data) ? j.data : Array.isArray(j?.models) ? j.models : []
    const ids = rows.map(r => String(r.id ?? r.name ?? '').replace(/^models\//, '')).filter(looksLikeModelId)
    return { status: 'yes', models: [...new Set(ids)].sort() }
  } catch {
    return { status: 'unknown', models: [] }
  }
}
