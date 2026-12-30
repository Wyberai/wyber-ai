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
