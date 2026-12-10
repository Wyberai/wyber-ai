import { describe, expect, it } from 'vitest'
import { parseAgent } from './ua'
import { sourceOf } from './sources'
import { speedWord, summarize, type EventRow, type ViewRow } from './summary'

const CHROME_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Mobile Safari/537.36'
const CHROME_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36'
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
const t = (m: number) => new Date(Date.UTC(2026, 11, 10, 10, m)).toISOString()

describe('who is visiting', () => {
  it('tells device, browser and system apart, and spots crawlers', () => {
    expect(parseAgent(CHROME_ANDROID)).toEqual({ bot: false, device: 'mobile', browser: 'Chrome', os: 'Android' })
    expect(parseAgent(CHROME_WIN)).toEqual({ bot: false, device: 'desktop', browser: 'Chrome', os: 'Windows' })
    expect(parseAgent(IPAD)).toMatchObject({ device: 'tablet', os: 'iOS' })
    expect(parseAgent(GOOGLEBOT).bot).toBe(true)
    expect(parseAgent(null).bot).toBe(true)
    expect(parseAgent('Lighthouse').bot).toBe(true)
  })
  it('names where a visit came from the way an owner would', () => {
    expect(sourceOf(null)).toBe('Direct')
    expect(sourceOf('https://www.google.com/search?q=bakery')).toBe('Search')
    expect(sourceOf('https://www.google.co.in/')).toBe('Search')
    expect(sourceOf('https://l.instagram.com/?u=x')).toBe('Instagram')
    expect(sourceOf('https://wa.me/919876543210')).toBe('WhatsApp')
    expect(sourceOf('https://t.co/abc')).toBe('X')
    expect(sourceOf('https://mail.google.com/mail/u/0')).toBe('Email')
    expect(sourceOf('https://www.somewhere-else.com/post')).toBe('somewhere-else.com')
    expect(sourceOf('not a url at all')).toBe('Direct')
  })
})

describe('the numbers', () => {
  const views: ViewRow[] = [
    { session_id: 'a', referrer: 'https://www.google.com/', user_agent: CHROME_ANDROID, country: 'IN', created_at: t(0) },
    { session_id: 'b', referrer: null, user_agent: CHROME_WIN, country: 'IN', created_at: t(5) },
    { session_id: 'c', referrer: 'https://l.instagram.com/', user_agent: CHROME_ANDROID, country: 'AE', created_at: t(9) },
    { session_id: 'c', referrer: null, user_agent: CHROME_ANDROID, country: 'AE', created_at: t(10) },
    { session_id: 'bot', referrer: null, user_agent: GOOGLEBOT, created_at: t(11) },
  ]
  const events: EventRow[] = [
    { session_id: 'a', kind: 'contact', name: 'whatsapp', value: null, created_at: t(1) },
    { session_id: 'a', kind: 'scroll', name: '25', value: null, created_at: t(1) },
    { session_id: 'a', kind: 'scroll', name: '50', value: null, created_at: t(1) },
    { session_id: 'b', kind: 'scroll', name: '25', value: null, created_at: t(6) },
    { session_id: 'c', kind: 'click', name: 'book a visit', value: null, created_at: t(10) },
    { session_id: 'a', kind: 'time', name: '', value: 40, created_at: t(2) },
    { session_id: 'b', kind: 'time', name: '', value: 20, created_at: t(7) },
    { session_id: 'a', kind: 'vital', name: 'lcp', value: 1800, created_at: t(2) },
    { session_id: 'b', kind: 'vital', name: 'lcp', value: 3000, created_at: t(7) },
    { session_id: 'bot', kind: 'contact', name: 'call', value: null, created_at: t(12) },
  ]
  const s = summarize(views, events, [{ session_id: 'z', referrer: null, user_agent: CHROME_WIN, created_at: t(0) }])

  it('counts visits and page loads without crawlers, against the period before', () => {
    expect(s.sessions).toEqual({ value: 3, previous: 1, change: 200 })
    expect(s.views.value).toBe(4)
    expect(s.pagesPerSession).toBe(1.3)
  })
  it('works out where people came from, on what, and from where', () => {
    expect(Object.fromEntries(s.sources.map(c => [c.label, c.count]))).toEqual({ Search: 1, Direct: 1, Instagram: 1 })
    expect(s.devices[0]).toEqual({ label: 'mobile', count: 2 })
    expect(s.countries).toEqual([{ label: 'IN', count: 2 }, { label: 'AE', count: 1 }])
    expect(s.hours[10]).toBe(3)
  })
  it('counts what people do, and leaves out what a crawler "did"', () => {
    expect(s.contact).toEqual({ call: 0, whatsapp: 1, email: 0, upi: 0, total: 1 })
    expect(s.clicks).toEqual([{ label: 'book a visit', count: 1 }])
    expect(s.engaged).toBe(67)
    expect(s.bounceRate).toBe(33)
    expect(s.hasEvents).toBe(true)
  })
  it('reads scroll depth, time on the page and speed', () => {
    expect(s.scroll).toEqual([{ depth: 25, share: 100 }, { depth: 50, share: 50 }, { depth: 75, share: 0 }, { depth: 100, share: 0 }])
    expect(s.avgSeconds).toBe(30)
    expect(s.vitals).toEqual({ lcpMs: 2400, cls: null, samples: 2 })
    expect(speedWord(2400)).toBe('Fast')
    expect(speedWord(3500)).toBe('Could be faster')
    expect(speedWord(6000)).toBe('Slow')
    expect(speedWord(null)).toBeNull()
  })
  it('is calm with no data at all', () => {
    const e = summarize([], [])
    expect(e.sessions).toEqual({ value: 0, previous: 0, change: null })
    expect(e.bounceRate).toBeNull()
    expect(e.avgSeconds).toBeNull()
    expect(e.hasEvents).toBe(false)
    expect(e.sources).toEqual([])
  })
})

import { cleanEvents } from './events'
describe('what a browser may report', () => {
  it('keeps known kinds with short names and sane numbers, and drops the rest', () => {
    const out = cleanEvents([
      { kind: 'contact', name: 'whatsapp' }, { kind: 'form', name: 'signup' }, { kind: 'contact', name: 'steal' }, { kind: 'click', name: '  Book   a visit  ' + 'x'.repeat(100) },
      { kind: 'scroll', name: '50' }, { kind: 'scroll', name: '33' }, { kind: 'time', value: 42 }, { kind: 'time', value: 'abc' }, { kind: 'vital', name: 'lcp', value: -5 },
      { kind: 'vital', name: 'secrets', value: 1 }, { kind: 'password', name: 'hunter2' }, null, 'x',
    ])
    expect(out.map(e => `${e.kind}:${e.name.slice(0, 12)}`)).toEqual(['contact:whatsapp', 'form:signup', 'click:Book a visit', 'scroll:50', 'time:', 'time:', 'vital:lcp'])
    expect(out[2].name.length).toBeLessThanOrEqual(60)
    expect(out[4].value).toBe(42)
    expect(out[5].value).toBeNull()
    expect(out[6].value).toBe(0)
  })
  it('keeps at most twelve from one batch, and ignores anything that is not a list', () => {
    expect(cleanEvents(Array.from({ length: 50 }, () => ({ kind: 'form', name: 'f' })))).toHaveLength(12)
    expect(cleanEvents('nope')).toEqual([])
    expect(cleanEvents(undefined)).toEqual([])
  })
})

import { readings } from './readings'
import type { Summary } from './summary'
describe('what the numbers suggest', () => {
  const base = summarize([], [])
  const make = (patch: Partial<Summary>): Summary => ({ ...base, ...patch })
  it('says nothing until there is enough to say', () => {
    expect(readings(make({ sessions: { value: 4, previous: 0, change: null }, devices: [{ label: 'mobile', count: 4 }] }), 'website')).toEqual([])
  })
  it('reads each number plainly', () => {
    const r = readings(make({
      sessions: { value: 40, previous: 30, change: 33 }, devices: [{ label: 'mobile', count: 30 }], hasEvents: true,
      scroll: [{ depth: 25, share: 40 }, { depth: 50, share: 20 }, { depth: 75, share: 10 }, { depth: 100, share: 5 }],
      contact: { call: 0, whatsapp: 0, email: 0, upi: 0, total: 0 }, vitals: { lcpMs: 5200, cls: 0.1, samples: 9 }, bounceRate: 80,
    }), 'website')
    expect(r).toHaveLength(4)
    expect(r[0]).toContain('75% of visits are on a phone')
    expect(r.join(' ')).toContain('Only 40% of visitors scroll')
    expect(r.join(' ')).toContain('Nobody tapped call')
  })
  it('praises what is working, with the number', () => {
    const r = readings(make({ sessions: { value: 100, previous: 80, change: 25 }, hasEvents: true, contact: { call: 3, whatsapp: 8, email: 0, upi: 0, total: 11 } }), 'website')
    expect(r.join(' ')).toContain('11% of visits end in a call')
  })
  it('asks different questions of an app than of a website', () => {
    const r = readings(make({ sessions: { value: 30, previous: 0, change: null }, hasEvents: true, forms: 0 }), 'saas')
    expect(r.join(' ')).toContain('submitted a form')
    expect(r.join(' ')).not.toContain('Nobody tapped call')
  })
})
