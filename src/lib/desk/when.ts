// A meeting time as the lead would read it: in their country's time, and named.

import { dialable, MARKETS, type Market } from './dialer'

const NAME: Record<Market, string> = { AE: 'Dubai time', IN: 'India time', US: 'US Eastern time' }
const BY_ZONE: Record<string, string> = { 'Asia/Dubai': 'Dubai time', 'Asia/Kolkata': 'India time', 'America/New_York': 'US Eastern time' }

export function meetingTime(iso: string, lead?: { phone?: string | null; country?: string | null } | null): string {
  const found = dialable(lead?.phone ?? null, lead?.country)
  const country = (lead?.country ?? '').trim()
  const market = found?.market ?? (/^(uae|united arab emirates|dubai)$/i.test(country) ? 'AE' : /^india$/i.test(country) ? 'IN' : /^(us|usa|united states|canada)$/i.test(country) ? 'US' : null)
  const zone = market ? MARKETS[market].tz : process.env.DESK_TIMEZONE || 'Asia/Dubai'
  const when = new Date(iso).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: zone })
  return `${when} ${market ? NAME[market] : BY_ZONE[zone] ?? zone}`
}
