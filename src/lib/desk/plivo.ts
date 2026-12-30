// India calls through Plivo. By default Plivo rings the SDR's own Indian phone and then connects the lead, so both
// ends are inside India as Plivo requires. Calling from the browser is behind PLIVO_BROWSER: Plivo's documents do
// not say it is allowed for Indian numbers, so switch it on only once Plivo has confirmed it in writing.

import { createHmac, timingSafeEqual } from 'crypto'
import { dialable, marketNow } from './dialer'
import { doNotCall } from './rules'

const env = () => ({ id: process.env.PLIVO_AUTH_ID ?? '', token: process.env.PLIVO_AUTH_TOKEN ?? '', number: process.env.PLIVO_CALLER_ID ?? '' })

export const plivoReady = (): boolean => Object.values(env()).every(Boolean)
export const plivoBrowser = (): boolean => process.env.PLIVO_BROWSER === 'true' && !!process.env.PLIVO_ENDPOINT_USERNAME && !!process.env.PLIVO_APP_ID
export const appBase = (origin: string): string => (process.env.NEXT_PUBLIC_APP_URL ?? origin).replace(/\/$/, '')

/**
 * Why this lead may not be rung through Plivo, or null. Indian rules bar sales calls from an ordinary number and
 * allow them from a 140 number only to people who agreed, so it is only for people who asked us.
 */
export function indiaBlock(lead: { phone: string | null; country?: string | null; tags?: string[] | null; notes?: string | null; lost_reason?: string | null; enquired_at?: string | null }, now: Date = new Date()): string | null {
  if (doNotCall(lead)) return 'This person asked not to be called.'
  if (dialable(lead.phone, lead.country)?.market !== 'IN') return 'This is for Indian numbers.'
  if (!lead.enquired_at) return 'Recorded India calls are only for people who asked us to get in touch.'
  if (!marketNow('IN', now).open) return 'It is outside calling hours for them.'
  return null
}

/** The SDR's own phone, only if it is an Indian number. */
export const agentNumber = (phone: string | null | undefined): string | null => {
  const n = dialable(phone ?? null, 'IN')
  return n?.market === 'IN' && /^\+91\d{10}$/.test(n.number) ? n.number : null
}

/** Plivo's V3 signature for a form POST to a URL with no query string (as their own SDK builds it). */
export function plivoSignature(url: string, params: Record<string, string>, nonce: string, token: string): string {
  const fields = Object.keys(params).sort().map(k => k + params[k]).join('')
  return createHmac('sha256', token).update(`${url}${fields ? `?${fields}` : ''}.${nonce}`).digest('base64')
}

export function fromPlivo(url: string, params: Record<string, string>, headers: Headers): boolean {
  const { token } = env()
  const nonce = headers.get('x-plivo-signature-v3-nonce')
  const signature = headers.get('x-plivo-signature-v3')
  if (!token || !nonce || !signature) return false
  const want = Buffer.from(plivoSignature(url, params, nonce, token))
  return signature.split(',').some(s => { const got = Buffer.from(s.trim()); return got.length === want.length && timingSafeEqual(got, want) })
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const doc = (inner: string) => `<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`

/** Record the whole call, tell the person before they are joined, then ring them from our number. */
export function bridgeXml(to: string, base: string, callId: string): string {
  const at = `${xml(base)}/api/desk/voice/plivo`
  return doc(`<Record recordSession="true" redirect="false" maxLength="3600" callbackUrl="${at}/record/${xml(callId)}" callbackMethod="POST"/>`
    + `<Dial callerId="${xml(env().number)}" action="${at}/done/${xml(callId)}" method="POST" confirmSound="${at}/notice/all"><Number>${xml(to)}</Number></Dial>`)
}

export const speakXml = (line: string): string => doc(`<Speak>${xml(line)}</Speak>`)
export const emptyXml = doc('')

const auth = () => `Basic ${Buffer.from(`${env().id}:${env().token}`).toString('base64')}`
const account = () => `https://api.plivo.com/v1/Account/${env().id}`

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`${account()}${path}`, { method: 'POST', headers: { authorization: auth(), 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) })
  const data = await r.json().catch(() => ({})) as Record<string, unknown>
  if (!r.ok) throw new Error(`Plivo refused: ${String(data.error ?? r.status)}`)
  return data as T
}

export async function ringAgent(agent: string, base: string, callId: string): Promise<void> {
  const at = `${base}/api/desk/voice/plivo`
  await post('/Call/', { from: env().number, to: agent, answer_url: `${at}/answer/${callId}`, answer_method: 'POST', hangup_url: `${at}/hangup/${callId}`, hangup_method: 'POST', time_limit: 3600 })
}

/** A five-minute pass for the browser to place calls through our Plivo application. Only Plivo can sign these. */
export async function browserToken(now: number = Math.floor(Date.now() / 1000)): Promise<string> {
  const r = await post<{ token: string }>('/JWT/Token/', { iss: env().id, sub: process.env.PLIVO_ENDPOINT_USERNAME, nbf: now - 30, exp: now + 300, app: process.env.PLIVO_APP_ID, per: { voice: { incoming_allow: false, outgoing_allow: true } } })
  return r.token
}

/** A recording, fetched with our login. Only Plivo's own addresses, so a bad record cannot send the login elsewhere. */
export async function plivoRecording(url: string): Promise<Response | null> {
  let u: URL
  try { u = new URL(url) } catch { return null }
  if (u.protocol !== 'https:' || !/(^|\.)plivo\.com$/.test(u.hostname)) return null
  return fetch(u, { headers: { authorization: auth() }, signal: AbortSignal.timeout(20_000) })
}

/** What a call cost in US dollars. Plivo bills in the account's currency, so the rate has to be given. */
export async function plivoCost(ids: string[]): Promise<number | null> {
  const rate = Number(process.env.PLIVO_USD_PER_UNIT)
  if (!plivoReady() || !(rate > 0)) return null
  let total = 0
  for (const id of ids) {
    const r = await fetch(`${account()}/Call/${encodeURIComponent(id)}/`, { headers: { authorization: auth() }, signal: AbortSignal.timeout(20_000) })
    if (!r.ok) return null
    const amount = Number((await r.json() as { total_amount?: string }).total_amount)
    if (!Number.isFinite(amount)) return null
    total += amount
  }
  return total * rate
}

// ── Power dialing and call-backs ────────────────────────────────────────────

export const roomXml = (room: string): string => doc(`<Conference enterSound="" exitSound="" startConferenceOnEnter="true" endConferenceOnExit="true">${xml(room)}</Conference>`)

export function joinXml(room: string, base: string, callId: string): string {
  return doc(`<Speak>This call may be recorded for quality.</Speak>`
    + `<Record recordSession="true" redirect="false" maxLength="3600" callbackUrl="${xml(base)}/api/desk/voice/power/plivo/record/${xml(callId)}" callbackMethod="POST"/>`
    + `<Conference enterSound="" exitSound="" startConferenceOnEnter="true" endConferenceOnExit="false">${xml(room)}</Conference>`)
}

export async function ringRoom(agent: string, base: string, room: string): Promise<void> {
  const at = `${base}/api/desk/voice/power/plivo`
  await post('/Call/', { from: env().number, to: agent, answer_url: `${at}/agent/${room}`, answer_method: 'POST', time_limit: 14400 })
}

export async function ringLead(to: string, base: string, callId: string): Promise<string> {
  const at = `${base}/api/desk/voice/power/plivo`
  const r = await post<{ request_uuid: string }>('/Call/', { from: env().number, to, answer_url: `${at}/answer/${callId}`, answer_method: 'POST', hangup_url: `${at}/hangup/${callId}`, hangup_method: 'POST', ring_timeout: 25, time_limit: 3600 })
  return r.request_uuid
}

/** `ringing` cancels a call not yet answered, which Plivo knows by its request id. */
export async function endCall(id: string, ringing: boolean): Promise<void> {
  await fetch(`${account()}/${ringing ? 'Request' : 'Call'}/${encodeURIComponent(id)}/`, { method: 'DELETE', headers: { authorization: auth() }, signal: AbortSignal.timeout(20_000) })
}

export async function roomLive(room: string): Promise<boolean> {
  const r = await fetch(`${account()}/Conference/${encodeURIComponent(room)}/`, { headers: { authorization: auth() }, signal: AbortSignal.timeout(20_000) })
  return r.ok && Number((await r.json() as { conference_member_count?: string | number }).conference_member_count ?? 0) > 0
}

export function callbackXml(ownerPhone: string | null, base: string, callId: string): string {
  const at = `${xml(base)}/api/desk/voice/inbound/plivo`
  if (!ownerPhone) return messageXml(base, callId)
  // Our number is shown to the SDR: Plivo only lets a number of ours place the second leg.
  return doc(`<Speak>This call may be recorded for quality.</Speak><Record recordSession="true" redirect="false" maxLength="3600" callbackUrl="${at}/record/${xml(callId)}" callbackMethod="POST"/>`
    + `<Dial callerId="${xml(env().number)}" timeout="25" action="${at}/after/${xml(callId)}" method="POST"><Number>${xml(ownerPhone)}</Number></Dial>`)
}
export const messageXml = (base: string, callId: string): string =>
  doc(`<Speak>Thank you for calling Wyber A I. Please leave your name and a good time to call you back.</Speak><Record maxLength="120" playBeep="true" action="${xml(base)}/api/desk/voice/inbound/plivo/record/${xml(callId)}" method="POST" redirect="false"/>`)
export const byeXml = doc('<Hangup/>')
