import { afterEach, describe, expect, it } from 'vitest'
import { mayNotEmail, normalizePhone } from '@/lib/crm/contact'
import { isAutoReply, ownWords } from './reply-text'
import { available, holder, onDuty } from './team'
import { meetingTime } from './when'

afterEach(() => { delete process.env.DESK_TEST_EMAILS; delete process.env.DESK_TEST_ONLY })

describe('replies', () => {
  it('does not read our quoted unsubscribe line as theirs', () => {
    const own = ownWords('Yes, call me at 3.\n\nOn Tue, 29 Dec 2026, Sam <s@x.co> wrote:\n> Hi,\n> Unsubscribe: https://x.y/u')
    expect(own).toBe('Yes, call me at 3.')
    expect(ownWords('Sounds good\n\nUnsubscribe: https://x.y/u')).toBe('Sounds good')
  })
  it('knows an out-of-office from a person', () => {
    expect(isAutoReply('Automatic reply: Following our call', '')).toBe(true)
    expect(isAutoReply('Re: hello', 'I am out of the office until Monday')).toBe(true)
    expect(isAutoReply('Re: hello', 'We are moving out of our office system, can you help?')).toBe(false)
  })
})

describe('UAE numbers', () => {
  it('matches every way of writing one mobile', () => {
    const forms = ['+971 50 123 4567', '00971501234567', '050 123 4567', '501234567', '+971 050 123 4567']
    expect(new Set(forms.map(normalizePhone))).toEqual(new Set(['1501234567']))
  })
  it('leaves Indian and US numbers alone', () => {
    expect(normalizePhone('+91 98765 43210')).toBe('9876543210')
    expect(normalizePhone('+1 415 555 2671')).toBe('4155552671')
  })
})

describe('the team', () => {
  const sdr = { email: 'a@x.co', name: 'A', role: 'sdr', active: true, timezone: 'Asia/Dubai', work_start: 9, work_end: 18 }
  const noon = new Date('2026-12-30T08:00:00Z'), night = new Date('2026-12-30T20:00:00Z')
  it('drops someone switched off', () => {
    expect(holder('a@x.co', [{ ...sdr, active: false }])).toBeNull()
    expect(holder('a@x.co', [sdr])).toBe('a@x.co')
  })
  it('keeps hours and leave', () => {
    expect(onDuty(sdr, noon)).toBe(true)
    expect(onDuty(sdr, night)).toBe(false)
    const off = { ...sdr, email: 'b@x.co', away: true }
    expect(available([sdr, off], night)).toEqual([sdr])
  })
})

describe('test mode', () => {
  it('lets a listed address of ours through, and nothing else of ours', () => {
    expect(mayNotEmail('me@wyberai.com')).toBeTruthy()
    process.env.DESK_TEST_EMAILS = 'me@wyberai.com, stranger@gmail.com'
    expect(mayNotEmail('me@wyberai.com')).toBeNull()
  })
  it('emails no real person while testing', () => {
    process.env.DESK_TEST_ONLY = 'true'
    expect(mayNotEmail('lead@acme.example')).toMatch(/Test mode/)
  })
})

it('gives a meeting time in the lead country', () => {
  expect(meetingTime('2026-12-30T06:00:00Z', { country: 'India' })).toMatch(/11:30 India time$/)
  expect(meetingTime('2026-12-30T06:00:00Z', { phone: '+971501234567' })).toMatch(/10:00 Dubai time$/)
})
