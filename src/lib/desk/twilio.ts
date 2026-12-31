// Calls from the browser through Twilio, for US and Canada numbers. UAE and India numbers are not rung this way:
// Twilio cannot show a local number there. Recording is announced to the person before they are connected.

import { createHmac, timingSafeEqual } from 'crypto'

const env = () => ({
  sid: process.env.TWILIO_ACCOUNT_SID ?? '', token: process.env.TWILIO_AUTH_TOKEN ?? '',
  key: process.env.TWILIO_API_KEY_SID ?? '', secret: process.env.TWILIO_API_KEY_SECRET ?? '',
  app: process.env.TWILIO_TWIML_APP_SID ?? '', number: process.env.TWILIO_CALLER_ID ?? '',
})

export const callingReady = (): boolean => Object.values(env()).every(Boolean)
export const callerId = (): string => env().number

const b64 = (v: unknown) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url')

/** A one-hour pass for this SDR's browser to place calls through our TwiML app, and nothing else. */
export function accessToken(identity: string, now: number = Math.floor(Date.now() / 1000)): string {
  const e = env()
  const head = b64({ typ: 'JWT', alg: 'HS256', cty: 'twilio-fpa;v=1' })
  const body = b64({ jti: `${e.key}-${now}`, iss: e.key, sub: e.sid, iat: now, exp: now + 3600, grants: { identity, voice: { outgoing: { application_sid: e.app } } } })
  return `${head}.${body}.${createHmac('sha256', e.secret).update(`${head}.${body}`).digest('base64url')}`
}

/** Twilio signs what it sends us with our auth token; anything else is a stranger. */
export function fromTwilio(url: string, params: Record<string, string>, signature: string | null): boolean {
  const { token } = env()
  if (!token || !signature) return false
  const data = url + Object.keys(params).sort().map(k => k + params[k]).join('')
  const want = Buffer.from(createHmac('sha1', token).update(data).digest('base64'))
  const got = Buffer.from(signature)
  return want.length === got.length && timingSafeEqual(want, got)
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export const dialXml = (to: string, base: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?><Response><Dial callerId="${xml(callerId())}" answerOnBridge="true" record="record-from-answer-dual" action="${xml(base)}/api/desk/voice/status">`
  + `<Number url="${xml(base)}/api/desk/voice/twiml?say=recorded">${xml(to)}</Number></Dial></Response>`

export const recordedXml = '<?xml version="1.0" encoding="UTF-8"?><Response><Say>This call may be recorded for quality.</Say></Response>'
export const sayXml = (line: string): string => `<?xml version="1.0" encoding="UTF-8"?><Response><Say>${xml(line)}</Say></Response>`

async function api(path: string): Promise<Response> {
  const e = env()
  return fetch(`https://api.twilio.com/2010-04-01/Accounts/${e.sid}/${path}`, { headers: { authorization: `Basic ${Buffer.from(`${e.sid}:${e.token}`).toString('base64')}` }, signal: AbortSignal.timeout(20_000) })
}

export const recording = (sid: string): Promise<Response> => api(`Recordings/${encodeURIComponent(sid)}.mp3`)

/** What Twilio charged for a call, once it has worked it out. Includes the leg to the person rung. */
export async function callCost(sid: string): Promise<number | null> {
  const [parent, children] = await Promise.all([api(`Calls/${encodeURIComponent(sid)}.json`), api(`Calls.json?ParentCallSid=${encodeURIComponent(sid)}`)])
  if (!parent.ok || !children.ok) return null
  const legs = [await parent.json() as { price: string | null }, ...((await children.json() as { calls?: { price: string | null }[] }).calls ?? [])]
  if (legs.some(l => l.price === null || l.price === undefined)) return null
  return legs.reduce((sum, l) => sum + Math.abs(Number(l.price)), 0)
}

// ── Power dialing and call-backs ────────────────────────────────────────────

/** The SDR waits here; each person rung is brought in when they answer. */
export const roomXml = (room: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?><Response><Dial><Conference beep="false" startConferenceOnEnter="true" endConferenceOnExit="true">${xml(room)}</Conference></Dial></Response>`

export const joinXml = (room: string, base: string, callId: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?><Response><Say>This call may be recorded for quality.</Say>`
  + `<Start><Recording track="both" recordingStatusCallback="${xml(base)}/api/desk/voice/power/twilio/record/${xml(callId)}"/></Start>`
  + `<Dial><Conference beep="false" startConferenceOnEnter="true" endConferenceOnExit="false">${xml(room)}</Conference></Dial></Response>`

async function form(path: string, fields: [string, string][]): Promise<Record<string, unknown>> {
  const e = env()
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${e.sid}/${path}`, {
    method: 'POST', body: new URLSearchParams(fields), signal: AbortSignal.timeout(20_000),
    headers: { authorization: `Basic ${Buffer.from(`${e.sid}:${e.token}`).toString('base64')}` },
  })
  const data = await r.json().catch(() => ({})) as Record<string, unknown>
  if (!r.ok) throw new Error(`Twilio refused: ${String(data.message ?? r.status)}`)
  return data
}

export async function ringLead(to: string, base: string, callId: string): Promise<string> {
  const at = `${base}/api/desk/voice/power/twilio`
  const r = await form('Calls.json', [['To', to], ['From', callerId()], ['Url', `${at}/answer/${callId}`], ['Timeout', '25'], ['StatusCallback', `${at}/status/${callId}`], ['StatusCallbackEvent', 'ringing'], ['StatusCallbackEvent', 'completed']])
  return String(r.sid)
}
export const endCall = async (sid: string): Promise<void> => { await form(`Calls/${encodeURIComponent(sid)}.json`, [['Status', 'completed']]) }

/** True only while the SDR is waiting in their room, so nobody is rung with no one there to speak. */
export async function roomLive(room: string): Promise<boolean> {
  const r = await api(`Conferences.json?FriendlyName=${encodeURIComponent(room)}&Status=in-progress`)
  return r.ok && ((await r.json() as { conferences?: unknown[] }).conferences?.length ?? 0) > 0
}

const xmlDoc = (inner: string) => `<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`

/** Someone ringing us back: try their SDR's phone, then take a message. */
export function callbackXml(ownerPhone: string | null, base: string, callId: string): string {
  const at = `${xml(base)}/api/desk/voice/inbound/twilio`
  if (!ownerPhone) return messageXml(base, callId)
  return xmlDoc(`<Say>This call may be recorded for quality.</Say><Dial timeout="25" answerOnBridge="true" record="record-from-answer-dual" recordingStatusCallback="${at}/record/${xml(callId)}" action="${at}/after/${xml(callId)}"><Number>${xml(ownerPhone)}</Number></Dial>`)
}
export const messageXml = (base: string, callId: string): string =>
  xmlDoc(`<Say>Thank you for calling Wyber A I. Please leave your name and a good time to call you back.</Say><Record maxLength="120" playBeep="true" recordingStatusCallback="${xml(base)}/api/desk/voice/inbound/twilio/record/${xml(callId)}" action="${xml(base)}/api/desk/voice/inbound/twilio/bye/${xml(callId)}"/>`)
export const byeXml = xmlDoc('<Hangup/>')
