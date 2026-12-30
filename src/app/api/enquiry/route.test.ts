import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const record = vi.fn()
const alert = vi.fn()
let allowMail = true
const writes: [string, Record<string, unknown>][] = []
vi.mock('@/lib/desk/inbound', () => ({ recordEnquiry: (...a: unknown[]) => record(...a) }))
vi.mock('@/lib/email', () => ({ sendDeskEnquiryAlert: (...a: unknown[]) => alert(...a) }))
vi.mock('@/lib/rate-limit-db', () => ({ rateLimitDb: async (key: string) => ({ allowed: key === 'enquiry-info-mail' ? allowMail : true }) }))
vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: async () => ({
    from: (table: string) => {
      const q = {
        select: () => q, eq: () => q,
        insert: async (row: Record<string, unknown>) => { writes.push([table, row]); return { error: null } },
        update: (row: Record<string, unknown>) => { writes.push([table, row]); return q },
        maybeSingle: async () => ({ data: { need: null, budget_band: 'Over $50k', timeline: null } }),
      }
      return q
    },
  }),
}))

import { POST } from './route'

const good = { name: 'Omar Haddad', email: 'Omar@Gulfline.example', phone: '+971 50 123 4567', company: 'Gulfline', country: 'UAE', need: 'We track orders in spreadsheets', budget: 'Under $5k' }
const post = (body: unknown) => POST(new NextRequest('http://localhost/api/enquiry', { method: 'POST', body: JSON.stringify(body) }))

beforeEach(() => { writes.length = 0; allowMail = true; record.mockReset().mockResolvedValue('L1'); alert.mockReset().mockResolvedValue({}) })

describe('POST /api/enquiry', () => {
  it('puts the enquiry in the desk and asks for the information email', async () => {
    expect((await post(good)).status).toBe(200)
    expect(record.mock.calls[0][1]).toMatchObject({ email: 'omar@gulfline.example', source: 'enquiry_form' })
    expect(record.mock.calls[0][3]).toEqual({ sendInfo: true })
    expect(alert).not.toHaveBeenCalled()
  })
  it('fills only what was blank on the lead', async () => {
    await post(good)
    expect(writes.find(w => w[0] === 'crm_contacts')?.[1]).toEqual({ need: good.need })
  })
  it('stops the automatic email at the daily ceiling, and still takes the enquiry', async () => {
    allowMail = false
    expect((await post(good)).status).toBe(200)
    expect(record.mock.calls[0][3]).toEqual({ sendInfo: false })
  })
  it('emails us when the desk cannot save it, and says so only when both fail', async () => {
    record.mockResolvedValue(null)
    expect((await post(good)).status).toBe(200)
    expect(alert).toHaveBeenCalledTimes(1)
    alert.mockRejectedValue(new Error('down'))
    expect((await post(good)).status).toBe(502)
  })
  it.each([
    ['a link as the name', { name: 'see evil.example' }],
    ['a web address as the name', { name: 'http://evil.example' }],
    ['a link as the company', { company: 'www.evil.example' }],
    ['a bad email', { email: 'nope' }],
    ['a bad phone', { phone: '12' }],
    ['nothing about the need', { need: 'hi' }],
  ])('refuses %s', async (_what, change) => {
    expect((await post({ ...good, ...change })).status).toBe(400)
    expect(record).not.toHaveBeenCalled()
  })
  it('quietly ignores a bot', async () => {
    expect((await post({ ...good, website: 'x' })).status).toBe(200)
    expect(record).not.toHaveBeenCalled()
  })
})
