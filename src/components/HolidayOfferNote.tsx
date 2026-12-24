'use client'

import { useEffect, useState, type CSSProperties } from 'react'
import { HOLIDAY_OFFER_LINE, holidayOfferLive } from '@/lib/offers/holiday'

/** The offer line on public pages. Checked in the browser, so a page cached before 5 January cannot keep showing it after. */
export function HolidayOfferNote({ style }: { style?: CSSProperties }) {
  const [live, setLive] = useState(false)
  useEffect(() => setLive(holidayOfferLive()), [])
  if (!live) return null
  return <p data-testid="holiday-offer" style={{ margin: '14px 0 0', fontSize: 14, fontWeight: 650, lineHeight: 1.45, ...style }}>{HOLIDAY_OFFER_LINE}</p>
}
