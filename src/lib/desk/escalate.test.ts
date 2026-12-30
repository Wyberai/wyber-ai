import { beforeEach, describe, expect, it, vi } from 'vitest'

const alert = vi.fn(async (..._a: unknown[]) => ({}))
const notice = vi.fn(async (..._a: unknown[]) => ({}))
vi.mock('@/lib/email', () => ({ sendDeskEnquiryAlert: (...a: unknown[]) => alert(...a), sendDeskNotice: (...a: unknown[]) => notice(...a) }))

import { escalate } from './escalate'

type Row = Record<string, unknown>
let db: Record<string, Row[]> = {}
const admin = {
  from(table: string) {
    let op = 'select'; let payload: Row = {}; let id: unknown
    const q: Record<string, unknown> = {
      select: () => q, gte: () => q, is: () => q, limit: () => q,
      eq: (_c: string, v: unknown) => { id = v; return q },
      insert: (p: Row) => { op = 'insert'; payload = p; return q },
      update: (p: Row) => { op = 'update'; payload = p; return q },
      then: (ok: (v: unknown) => unknown) => {
        const rows = (db[table] ??= [])
        if (op === 'insert') {
          // The dedupe column is unique in the database.
          if (payload.dedupe && rows.some(r => r.dedupe === payload.dedupe)) return ok({ data: null, error: { message: 'duplicate' } })
          rows.push(payload)
        }
        if (op === 'update') rows.filter(r => r.id === id).forEach(r => Object.assign(r, payload))
        return ok({ data: rows, error: null })
      },
    }
    return q
  },
}

const now = new Date('2026-12-30T10:00:00Z')
const lead = (mins: number) => ({ id: 'L1', name: 'Omar', stage: 'new', tags: [], notes: null, lost_reason: null, owner_email: 'a@x.co', enquired_at: new Date(now.getTime() - mins * 60_000).toISOString(), answered_at: null })
beforeEach(() => {
  alert.mockClear(); notice.mockClear()
  db = { sales_team: [{ email: 'boss@x.co', role: 'lead' }, { email: 'a@x.co', role: 'sdr' }, { email: 'b@x.co', role: 'sdr' }], crm_contacts: [], desk_drafts: [], crm_activities: [] }
})

describe('an unanswered enquiry', () => {
  it('is left alone at first', async () => {
    db.crm_contacts = [lead(10)]
    expect(await escalate(admin, now)).toEqual({ told: 0, moved: 0 })
  })
  it('reaches the team lead once', async () => {
    db.crm_contacts = [lead(45)]
    await escalate(admin, now)
    await escalate(admin, now)
    expect(notice).toHaveBeenCalledTimes(1)
    expect(notice.mock.calls[0][0]).toBe('boss@x.co')
  })
  it('moves to another SDR after two hours, once', async () => {
    db.crm_contacts = [lead(150)]
    expect(await escalate(admin, now)).toEqual({ told: 1, moved: 1 })
    expect(db.crm_contacts[0].owner_email).toBe('b@x.co')
    expect(await escalate(admin, now)).toEqual({ told: 0, moved: 0 })
    expect(alert).toHaveBeenCalledTimes(1)
  })
})
