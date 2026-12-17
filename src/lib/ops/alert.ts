// Tells the founder by email when something breaks, before a customer has to. Sentry keeps the full record; this is the
// knock on the door. One email per distinct fault in six hours, with a daily ceiling, and nothing personal in it.

import { createHash } from 'node:crypto'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { sendEmail } from '@/lib/email/transport'

export type FaultSource = 'server' | 'browser'
export interface Fault { source: FaultSource; message: string; path?: string; digest?: string }

const SIX_HOURS = 6 * 60 * 60 * 1000
const DAY = 24 * 60 * 60 * 1000
// Browser reports come from anyone's computer, so they get their own smaller ceiling and cannot use up the server's.
const DAILY: Record<FaultSource, number> = { server: 20, browser: 6 }

/** Keys, tokens, email addresses, long ids and query strings never travel in an alert. */
export function scrub(text: string): string {
  return String(text ?? '')
    .replace(/[?#][^\s"')]*/g, '')
    .replace(/\b(sk|pk|rk|whsec|ghp|gho|wyb|sbp|re|key|token)[_-][A-Za-z0-9_-]{8,}/gi, '[key]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}(\.[A-Za-z0-9_-]+){1,2}/g, '[token]')
    .replace(/[^\s@"'<>]+@[^\s@"'<>]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[id]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400)
}

/** The same fault with different numbers in it is still the same fault. */
export const signature = (f: Fault): string =>
  createHash('sha256').update(`${f.source}|${scrub(f.message).replace(/\d+/g, 'N')}|${scrub(f.path ?? '').replace(/[0-9a-f-]{8,}/gi, 'ID')}`).digest('hex').slice(0, 16)

export async function alertFounder(fault: Fault): Promise<boolean> {
  // Previews and local runs break on purpose; only the live site writes.
  if (process.env.VERCEL_ENV !== 'production') return false
  try {
    const sig = signature(fault)
    if (!(await rateLimitDb(`alert:${sig}`, 1, SIX_HOURS)).allowed) return false
    if (!(await rateLimitDb(`alert:day:${fault.source}`, DAILY[fault.source], DAY)).allowed) return false
    const message = scrub(fault.message) || 'No message'
    await sendEmail({
      from: 'WyberAi alerts <hello@wyberai.com>',
      to: process.env.ALERT_EMAIL || 'hello@wyberai.com',
      subject: `WyberAi ${fault.source} error: ${message.slice(0, 80)}`,
      text: [
        fault.source === 'server' ? 'Something failed on the server.' : 'A page failed in a visitor’s browser. (This is what their browser reported.)',
        '', `What: ${message}`, `Where: ${scrub(fault.path ?? '') || 'unknown'}`, fault.digest ? `Reference: ${scrub(fault.digest)}` : '',
        '', 'The same fault will not be emailed again for six hours. Full details are in Sentry.',
      ].join('\n'),
    })
    return true
  } catch (e) {
    console.error('[alert] could not send', e)
    return false
  }
}
