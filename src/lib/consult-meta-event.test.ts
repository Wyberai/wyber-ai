import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fbcFromClickId, scheduleEventFor } from './consult-meta-event'

const booking = { uid: 'abc123', attendees: [{ email: 'owner@example.ae' }], metadata: { landing: '/uae-consult', fbclid: 'IwAR0xyz' } }

describe('scheduleEventFor', () => {
  it('builds a Schedule event keyed by the booking, from the page the booking came from', () => {
    const e = scheduleEventFor(booking, 1_700_000_000_000)!
    expect(e.eventName).toBe('Schedule')
    expect(e.eventId).toBe('cal_abc123')
    expect(e.email).toBe('owner@example.ae')
    expect(e.eventSourceUrl).toBe('https://wyberai.com/uae-consult')
    expect(e.fbc).toBe('fb.1.1700000000000.IwAR0xyz')
  })

  it('gives the same event id for a webhook retry, so Meta counts it once', () => {
    expect(scheduleEventFor(booking)!.eventId).toBe(scheduleEventFor({ ...booking })!.eventId)
  })

  it('works with the email alone when the booking carries no ad click id', () => {
    const e = scheduleEventFor({ uid: 'u1', attendees: [{ email: 'a@b.co' }], metadata: { landing: '/consult' } })!
    expect(e.fbc).toBeNull()
    expect(e.email).toBe('a@b.co')
  })

  it('falls back to /consult for a missing or odd landing path', () => {
    for (const landing of [undefined, '/a/b?x=1', 'https://evil.example', '/UAE', 5]) {
      expect(scheduleEventFor({ ...booking, metadata: { landing } })!.eventSourceUrl).toBe('https://wyberai.com/consult')
    }
    expect(scheduleEventFor({ uid: 'u', attendees: [{ email: 'a@b.co' }] })!.eventSourceUrl).toBe('https://wyberai.com/consult')
  })

  it('cleans and caps the click id', () => {
    const e = scheduleEventFor({ ...booking, metadata: { fbclid: 'ab<c>"d' + 'x'.repeat(300) } }, 1)!
    expect(e.fbc).not.toMatch(/[<>"]/)
    expect(e.fbc!.length).toBeLessThanOrEqual('fb.1.1.'.length + 100)
  })

  it('sends nothing without a booking id or an email', () => {
    expect(scheduleEventFor({ attendees: [{ email: 'a@b.co' }] })).toBeNull()
    expect(scheduleEventFor({ uid: 'u', attendees: [] })).toBeNull()
    expect(scheduleEventFor({ uid: 'u', attendees: [{ email: '  ' }] })).toBeNull()
  })

  it('never sends the founder or test addresses, which are not leads', () => {
    for (const email of ['hello@wyberai.com', 'someone@wyberai.com', 'x@tryreconsignal.com', 'a@continuum.dev']) {
      expect(scheduleEventFor({ uid: 'u', attendees: [{ email }] }), email).toBeNull()
    }
  })

  it('sends no name, phone, intake answers or money value', () => {
    expect(Object.keys(scheduleEventFor(booking)!).sort()).toEqual(['email', 'eventId', 'eventName', 'eventSourceUrl', 'fbc'])
  })
})

describe('fbcFromClickId', () => {
  it('uses the format Meta expects', () => {
    expect(fbcFromClickId('AbC', 5)).toBe('fb.1.5.AbC')
  })
})

describe('the Cal.com webhook and the UAE page', () => {
  const route = fs.readFileSync('src/app/api/cal/webhook/route.ts', 'utf8')
  const created = route.indexOf("triggerEvent === 'BOOKING_CREATED'")
  const cancelled = route.indexOf("triggerEvent === 'BOOKING_CANCELLED'")

  it('tells Meta only when a booking is created, after the response, never on a cancel or reschedule', () => {
    const calls = [...route.matchAll(/sendMetaEvent\(/g)].map(m => m.index!)
    expect(calls).toHaveLength(1)
    expect(calls[0]).toBeGreaterThan(created)
    expect(calls[0]).toBeLessThan(cancelled)
    expect(route).toMatch(/after\(\(\) => sendMetaEvent\(/)
  })

  it('only sends an event after the booking has been saved', () => {
    expect(route.indexOf('scheduleEventFor(')).toBeGreaterThan(route.indexOf("onConflict: 'cal_booking_uid'"))
  })

  it('/uae-consult serves the UAE consult page and is public', () => {
    expect(fs.readFileSync('src/app/uae-consult/page.tsx', 'utf8')).toContain("from '@/components/consult/UaeView'")
    expect(fs.readFileSync('src/proxy.ts', 'utf8')).toContain("path.startsWith('/uae-consult')")
  })
})
