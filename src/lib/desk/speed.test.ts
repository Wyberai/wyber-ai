import { describe, expect, it } from 'vitest'
import { asksForInfo, pickOwner, responseStats, showWait, waiting, whatsappLink } from './speed'
import { dialQueue } from './dialer'
import { PLAYS } from './plays'

const at = (m: number) => new Date(Date.UTC(2026, 11, 30, 8, m)).toISOString()

describe('speed to lead', () => {
  it('lists the longest wait first and leaves out the answered', () => {
    expect(waiting([{ enquired_at: at(5) }, { enquired_at: at(1) }, { enquired_at: at(0), answered_at: at(2) }, {}]).map(l => l.enquired_at)).toEqual([at(1), at(5)])
  })
  it('takes the typical answer time from the middle', () => {
    const rows = [{ enquired_at: at(0), answered_at: at(2) }, { enquired_at: at(0), answered_at: at(4) }, { enquired_at: at(0), answered_at: at(30) }, { enquired_at: at(0) }]
    expect(responseStats(rows, new Date(at(40)))).toEqual({ enquiries: 4, medianMin: 4, waiting: 1 })
    expect(showWait(75)).toBe('1 h 15 min')
  })
  it('gives the next enquiry to the SDR with the fewest, not the team lead', () => {
    const team = [{ email: 'lead@x.example', role: 'lead' }, { email: 'a@x.example', role: 'sdr' }, { email: 'b@x.example', role: 'sdr' }]
    expect(pickOwner(team, ['a@x.example'])).toBe('b@x.example')
    expect(pickOwner([team[0]], [])).toBe('lead@x.example')
    expect(pickOwner([], [])).toBeNull()
  })
  it('reads a request for information, and not a refusal', () => {
    for (const s of ['Can you send me the details?', 'Please share your portfolio', 'I want more information', 'tell me more']) expect(asksForInfo(s), s).toBe(true)
    for (const s of ['Do not send me any more details', 'Thanks, see you Tuesday', 'We are not looking right now']) expect(asksForInfo(s), s).toBe(false)
  })
  it('makes a WhatsApp link only with a country code', () => {
    expect(whatsappLink('+971 50 123 4567', 'Hi there')).toBe('https://wa.me/971501234567?text=Hi%20there')
    expect(whatsappLink('9876543210')).toBeNull()
  })
  it('puts a waiting enquiry at the front of the dialer', () => {
    const base = { stage: 'new' as const, next_action_at: null, tags: [], notes: null, lost_reason: null, score: 0, tries: 0, today: 0, lastAt: null, lastOutcome: null, country: 'UAE', created_at: at(0) }
    const q = dialQueue([{ ...base, id: 'cold', phone: '+971501111111' }, { ...base, id: 'hot', phone: '+971502222222', enquired_at: at(1) }], new Date(at(10)))
    expect(q.map(l => [l.id, l.why])).toEqual([['hot', 'enquiry'], ['cold', 'new']])
  })
  it('keeps one information message that sends by itself', () => {
    expect(PLAYS.filter(p => p.mode === 'auto').map(p => p.key)).toEqual(['info_request'])
  })
})
