// The power dialer: one line for each SDR. They wait in a private room, the next person is rung, and joins them on
// answering. One line, so nobody who picks up is ever left without a person. Only people who asked us to get in
// touch: dialing by machine without that is not allowed in the US and needs registration in India.

import { createHash } from 'crypto'
import { dialQueue, type CallStats, type DialLead, type Market } from './dialer'

export type Provider = 'twilio' | 'plivo'
export const MARKET_OF: Record<Provider, Market> = { twilio: 'US', plivo: 'IN' }

/** The SDR's own room, worked out from who is signed in, never taken from the browser. */
export const roomFor = (email: string): string => `desk-${createHash('sha256').update(email.toLowerCase()).digest('hex').slice(0, 20)}`

export function powerQueue<T extends DialLead & CallStats>(leads: T[], provider: Provider, now: Date, skip: string[] = []) {
  const out = new Set(skip)
  return dialQueue(leads, now, MARKET_OF[provider]).filter(l => !!l.enquired_at && !out.has(l.id))
}

export const OVER = ['completed', 'busy', 'no-answer', 'failed', 'canceled']
