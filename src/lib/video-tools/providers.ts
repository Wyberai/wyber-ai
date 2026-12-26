// Making a video with the person's own account at a video service. They bring their key; we make one request for the
// command they approved and then ask for the result until it is ready. The addresses are fixed per service, never typed
// in, so a key can only ever be sent to the service it belongs to. Server only.

export type ProviderId = 'replicate' | 'fal' | 'luma'
type Fetch = typeof fetch

export interface VideoProvider {
  id: ProviderId
  label: string
  host: string
  /** The address stored with the key; it is how a saved key is recognised as this service. */
  url: string
  keyHint: string
  defaultModel: string
  models: string[]
  modelHelp: string
}

export const VIDEO_PROVIDERS: VideoProvider[] = [
  { id: 'replicate', label: 'Replicate', host: 'api.replicate.com', url: 'https://api.replicate.com/', keyHint: 'Starts with r8_', defaultModel: 'minimax/video-01', models: ['minimax/video-01', 'kwaivgi/kling-v1.6-standard', 'luma/ray', 'bytedance/seedance-1-lite'], modelHelp: 'owner/name of the model on Replicate' },
  { id: 'fal', label: 'fal.ai', host: 'queue.fal.run', url: 'https://queue.fal.run/', keyHint: 'Your fal key (id:secret)', defaultModel: 'fal-ai/minimax/video-01', models: ['fal-ai/minimax/video-01', 'fal-ai/kling-video/v2/master/text-to-video', 'fal-ai/luma-dream-machine'], modelHelp: 'the model path on fal, for example fal-ai/minimax/video-01' },
  { id: 'luma', label: 'Luma Dream Machine', host: 'api.lumalabs.ai', url: 'https://api.lumalabs.ai/', keyHint: 'Starts with luma-', defaultModel: 'ray-2', models: ['ray-2', 'ray-flash-2'], modelHelp: 'the Luma model name' },
]

export const providerFor = (id: string): VideoProvider | undefined => VIDEO_PROVIDERS.find(p => p.id === id)
/** Which service a saved connection is, from the address stored with its key; null for an ordinary MCP server. */
export function providerOfUrl(raw: string): VideoProvider | null {
  try { const h = new URL(raw).hostname; return VIDEO_PROVIDERS.find(p => p.host === h) ?? null } catch { return null }
}

export const looksLikeModel = (id: ProviderId, model: string): boolean =>
  id === 'luma' ? /^[a-z0-9][a-z0-9._-]{1,40}$/i.test(model) : /^[a-z0-9][a-z0-9._-]{0,60}(\/[a-z0-9][a-z0-9._-]{0,60}){1,4}$/i.test(model)

export type Check = { state: 'running' } | { state: 'done'; url: string } | { state: 'failed'; reason: string }

const VIDEO_URL = /^https:\/\/[^\s"'<>]+$/i
const urlIn = (v: unknown): string | null => {
  if (typeof v === 'string') return VIDEO_URL.test(v) ? v : null
  if (Array.isArray(v)) for (const x of v) { const u = urlIn(x); if (u) return u }
  if (v && typeof v === 'object') for (const x of Object.values(v)) { const u = urlIn(x); if (u) return u }
  return null
}
const reasonOf = (j: unknown, fallback: string): string => {
  const o = (j ?? {}) as Record<string, unknown>
  const m = o.detail ?? o.error ?? o.failure_reason ?? o.message
  return (typeof m === 'string' ? m : fallback).replace(/\s+/g, ' ').slice(0, 200)
}

async function json(res: Response): Promise<Record<string, unknown>> {
  return (await res.json().catch(() => ({}))) as Record<string, unknown>
}

/** Sends the command. Returns a handle to ask about later, or a plain reason it was refused. */
export async function startVideo(p: ProviderId, key: string, model: string, prompt: string, f: Fetch = fetch, extra: Record<string, unknown> = {}): Promise<{ handle: string } | { error: string }> {
  if (!looksLikeModel(p, model)) return { error: 'That model name does not look right.' }
  const refuse = (res: Response, j: Record<string, unknown>) => ({ error: res.status === 401 || res.status === 403 ? 'The service refused the key. Check it and save it again.' : res.status === 402 ? 'The service says the account has no credit left.' : reasonOf(j, `The service answered ${res.status}.`) })
  if (p === 'replicate') {
    const res = await f(`https://api.replicate.com/v1/models/${model}/predictions`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ input: { prompt } }) })
    const j = await json(res)
    if (!res.ok || typeof j.id !== 'string' || !/^[a-z0-9]{6,40}$/i.test(j.id)) return refuse(res, j)
    return { handle: j.id }
  }
  if (p === 'fal') {
    const res = await f(`https://queue.fal.run/${model}`, { method: 'POST', headers: { Authorization: `Key ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ...extra, prompt }) })
    const j = await json(res)
    const status = j.status_url, response = j.response_url
    if (!res.ok || typeof status !== 'string' || typeof response !== 'string' || !status.startsWith('https://queue.fal.run/') || !response.startsWith('https://queue.fal.run/')) return refuse(res, j)
    return { handle: JSON.stringify({ s: status, r: response }) }
  }
  const res = await f('https://api.lumalabs.ai/dream-machine/v1/generations', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, model }) })
  const j = await json(res)
  if (!res.ok || typeof j.id !== 'string' || !/^[a-z0-9-]{8,60}$/i.test(j.id)) return refuse(res, j)
  return { handle: j.id }
}

/** One look at how the video is getting on. */
export async function checkVideo(p: ProviderId, key: string, handle: string, f: Fetch = fetch): Promise<Check> {
  try {
    if (p === 'replicate') {
      if (!/^[a-z0-9]{6,40}$/i.test(handle)) return { state: 'failed', reason: 'That job is not valid.' }
      const res = await f(`https://api.replicate.com/v1/predictions/${handle}`, { headers: { Authorization: `Bearer ${key}` } })
      const j = await json(res)
      if (!res.ok) return { state: 'failed', reason: reasonOf(j, `The service answered ${res.status}.`) }
      if (j.status === 'succeeded') { const u = urlIn(j.output); return u ? { state: 'done', url: u } : { state: 'failed', reason: 'The service finished but gave no video.' } }
      if (j.status === 'failed' || j.status === 'canceled') return { state: 'failed', reason: reasonOf(j, 'The service could not make this video.') }
      return { state: 'running' }
    }
    if (p === 'fal') {
      let h: { s?: string; r?: string }
      try { h = JSON.parse(handle) } catch { return { state: 'failed', reason: 'That job is not valid.' } }
      if (!h.s?.startsWith('https://queue.fal.run/') || !h.r?.startsWith('https://queue.fal.run/')) return { state: 'failed', reason: 'That job is not valid.' }
      const st = await f(h.s, { headers: { Authorization: `Key ${key}` } })
      const sj = await json(st)
      if (!st.ok) return { state: 'failed', reason: reasonOf(sj, `The service answered ${st.status}.`) }
      if (sj.status !== 'COMPLETED') return { state: 'running' }
      const rs = await f(h.r, { headers: { Authorization: `Key ${key}` } })
      const rj = await json(rs)
      const u = rs.ok ? urlIn((rj.video ?? rj.videos ?? rj.output ?? rj)) : null
      return u ? { state: 'done', url: u } : { state: 'failed', reason: reasonOf(rj, 'The service finished but gave no video.') }
    }
    if (!/^[a-z0-9-]{8,60}$/i.test(handle)) return { state: 'failed', reason: 'That job is not valid.' }
    const res = await f(`https://api.lumalabs.ai/dream-machine/v1/generations/${handle}`, { headers: { Authorization: `Bearer ${key}` } })
    const j = await json(res)
    if (!res.ok) return { state: 'failed', reason: reasonOf(j, `The service answered ${res.status}.`) }
    if (j.state === 'completed') { const u = urlIn((j.assets as Record<string, unknown> | undefined)?.video); return u ? { state: 'done', url: u } : { state: 'failed', reason: 'The service finished but gave no video.' } }
    if (j.state === 'failed') return { state: 'failed', reason: reasonOf(j, 'The service could not make this video.') }
    return { state: 'running' }
  } catch {
    return { state: 'running' }
  }
}

/** Whether the key is accepted, using a request that costs nothing. Services with no such request are not checked. */
export async function checkKey(p: ProviderId, key: string, f: Fetch = fetch): Promise<'yes' | 'no' | 'unchecked'> {
  try {
    if (p === 'replicate') return (await f('https://api.replicate.com/v1/account', { headers: { Authorization: `Bearer ${key}` } })).ok ? 'yes' : 'no'
    if (p === 'luma') { const r = await f('https://api.lumalabs.ai/dream-machine/v1/generations?limit=1', { headers: { Authorization: `Bearer ${key}` } }); return r.ok ? 'yes' : r.status === 401 || r.status === 403 ? 'no' : 'unchecked' }
  } catch { /* fall through */ }
  return 'unchecked'
}
