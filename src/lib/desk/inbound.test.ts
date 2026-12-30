import { beforeEach, describe, expect, it, vi } from 'vitest'

const alert = vi.fn()
const follow = vi.fn()
vi.mock('@/lib/email', () => ({ sendDeskEnquiryAlert: (...a: unknown[]) => alert(...a) }))
const stop = vi.fn(async () => 0)
vi.mock('./outbound', () => ({ followUp: (...a: unknown[]) => follow(...a), stopEmails: () => stop() }))

import { flagEnquiry, markAnswered } from './inbound'

type Call = [table: string, what: 'insert' | 'update', row: Record<string, unknown>]
let calls: Call[] = []
const rows: Record<string, unknown[]> = { sales_team: [{ email: 'riya@x.example', name: 'Riya', role: 'sdr' }], crm_contacts: [] }
const admin = {
  from: (table: string) => {
    const q = {
      select: () => q, eq: () => q, gte: () => q, limit: () => q,
      insert: (row: Record<string, unknown>) => { calls.push([table, 'insert', row]); return q },
      update: (row: Record<string, unknown>) => { calls.push([table, 'update', row]); return q },
      then: (res: (v: unknown) => unknown) => Promise.resolve({ data: rows[table] ?? [], error: null }).then(res),
    }
    return q
  },
}
const lead = (more = {}) => ({ id: 'L1', name: 'Omar Haddad', company: 'Gulfline', phone: '+971501234567', email: 'omar@gulfline.example', owner_email: null, tags: [], notes: null, lost_reason: null, ...more }) as never
const patch = () => calls.find(c => c[0] === 'crm_contacts' && c[1] === 'update')?.[2]

beforeEach(() => { calls = []; alert.mockReset().mockResolvedValue({}); follow.mockReset().mockResolvedValue(null) })

describe('an enquiry', () => {
  it('gets an owner, starts the clock and alerts them', async () => {
    await flagEnquiry(admin, lead(), 'Booked a call')
    expect(patch()).toMatchObject({ owner_email: 'riya@x.example', answered_at: null, enquiry: 'Booked a call' })
    expect(alert.mock.calls[0][0]).toBe('riya@x.example')
    expect(follow).not.toHaveBeenCalled()
  })
  it('does not alert twice while they are still waiting', async () => {
    await flagEnquiry(admin, lead({ owner_email: 'riya@x.example', enquired_at: '2026-12-30T08:00:00Z' }), 'Booked a call')
    expect(alert).not.toHaveBeenCalled()
    expect(calls).toHaveLength(0)
  })
  it('sends the information when they asked, and records it when it could not go', async () => {
    follow.mockResolvedValue({ sent: false, note: 'Sending is switched off' })
    await flagEnquiry(admin, lead(), 'Asked', { sendInfo: true })
    expect(follow.mock.calls[0][2]).toBe('info_request')
    expect(calls.some(c => String(c[2].summary ?? '').startsWith('Information email not sent'))).toBe(true)
  })
  it('stops what was being sent to them, and never writes to a switched-off SDR', async () => {
    rows.sales_team = [{ email: 'gone@x.example', name: 'Gone', role: 'sdr', active: false }, { email: 'riya@x.example', name: 'Riya', role: 'sdr' }]
    await flagEnquiry(admin, lead({ owner_email: 'gone@x.example', stage: 'lost' }), 'Filled in the form')
    expect(stop).toHaveBeenCalled()
    expect(alert.mock.calls[0][0]).toBe('riya@x.example')
    expect(patch()).toMatchObject({ owner_email: 'riya@x.example', stage: 'replied' })
    rows.sales_team = [{ email: 'riya@x.example', name: 'Riya', role: 'sdr' }]
  })
  it('stops the clock only for someone who is waiting', async () => {
    await markAnswered(admin, lead())
    expect(calls).toHaveLength(0)
    await markAnswered(admin, lead({ enquired_at: '2026-12-30T08:00:00Z' }))
    expect(patch()).toHaveProperty('answered_at')
  })
})
