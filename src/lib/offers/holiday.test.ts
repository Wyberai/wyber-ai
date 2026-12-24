import { afterEach, describe, expect, it, vi } from 'vitest'
import { claimFreeFirstBuild, claimFreePlan, freeFirstBuildAvailable, holidayPicturesFree } from './holiday-server'
import { HOLIDAY_OFFER_ENDS, holidayOfferLive } from './holiday'

type Row = { user_id: string; amount: number; reason: string; created_at: string }
/** Just enough of the query builder for these reads and writes. */
function fakeDb(rows: Row[] = [], failReads = false) {
  const query = () => {
    const tests: ((r: Row) => boolean)[] = []
    let max = Infinity
    const q = {
      eq: (k: keyof Row, v: unknown) => (tests.push((r) => r[k] === v), q),
      like: (k: keyof Row, v: string) => (tests.push((r) => String(r[k]).startsWith(v.slice(0, -1))), q),
      in: (k: keyof Row, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
      order: () => q,
      limit: (n: number) => ((max = n), q),
      then: (done: (x: unknown) => unknown) =>
        done(failReads ? { data: null, error: new Error('down') } : { data: rows.filter((r) => tests.every((t) => t(r))).slice(0, max), error: null }),
    }
    return q
  }
  const db = {
    from: () => ({
      select: query,
      insert: async (row: Omit<Row, 'created_at'>) => (rows.push({ ...row, created_at: new Date().toISOString() }), { error: null }),
    }),
  }
  return { db: db as never, rows }
}
const A = '11111111-1111-1111-1111-111111111111'
const B = '22222222-2222-2222-2222-222222222222'
const at = (iso: string) => (vi.useFakeTimers(), vi.setSystemTime(Date.parse(iso)))
afterEach(() => vi.useRealTimers())

describe('holiday offer: first project free until 5 January', () => {
  it('runs to the end of 5 January and then stops', () => {
    expect(holidayOfferLive(Date.parse('2027-01-05T23:00:00Z'))).toBe(true)
    expect(holidayOfferLive(HOLIDAY_OFFER_ENDS)).toBe(false)
  })

  it('gives one project free, lets it retry, and charges for a second project', async () => {
    at('2026-12-25T10:00:00Z')
    const { db } = fakeDb()
    expect(await claimFreeFirstBuild(db, 'u', A, 100)).toBe(true)
    expect(await claimFreeFirstBuild(db, 'u', A, 100)).toBe(true)
    expect(await claimFreeFirstBuild(db, 'u', B, 100)).toBe(false)
    expect(await freeFirstBuildAvailable(db, 'u')).toBe(false)
  })

  it('stops retries on one project after five', async () => {
    at('2026-12-25T10:00:00Z')
    const { db } = fakeDb()
    for (let i = 0; i < 5; i++) expect(await claimFreeFirstBuild(db, 'u', A, 0)).toBe(true)
    expect(await claimFreeFirstBuild(db, 'u', A, 0)).toBe(false)
  })

  it('is not for someone who has built before, after the date, without a project, or when the database is down', async () => {
    at('2026-12-25T10:00:00Z')
    const built = fakeDb([{ user_id: 'u', amount: 100, reason: 'web-build', created_at: '2026-11-01T00:00:00Z' }])
    expect(await claimFreeFirstBuild(built.db, 'u', A, 500)).toBe(false)
    expect(await claimFreeFirstBuild(fakeDb().db, 'u', undefined, 100)).toBe(false)
    expect(await claimFreeFirstBuild(fakeDb([], true).db, 'u', A, 100)).toBe(false)
    at('2027-01-07T00:00:00Z')
    expect(await claimFreeFirstBuild(fakeDb().db, 'u', A, 100)).toBe(false)
  })

  it('covers that project’s pictures for a day', async () => {
    at('2026-12-25T10:00:00Z')
    const { db } = fakeDb()
    await claimFreeFirstBuild(db, 'u', A, 100)
    expect(await holidayPicturesFree(db, 'u', A)).toBe(true)
    expect(await holidayPicturesFree(db, 'u', B)).toBe(false)
    at('2026-12-27T10:00:00Z')
    expect(await holidayPicturesFree(db, 'u', A)).toBe(false)
  })

  it('gives three free plans before the first project', async () => {
    at('2026-12-25T10:00:00Z')
    const { db } = fakeDb()
    for (let i = 0; i < 3; i++) expect(await claimFreePlan(db, 'u', 100)).toBe(true)
    expect(await claimFreePlan(db, 'u', 100)).toBe(false)
  })
})
