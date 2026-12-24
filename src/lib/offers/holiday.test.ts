import { afterEach, describe, expect, it, vi } from 'vitest'
import { claimFreeFirstBuild, claimFreePlan, freeFirstBuildAvailable, holidayLocked, holidayPicturesFree, markHolidayPaid, normaliseEmail, type Claimant } from './holiday-server'
import { HOLIDAY_OFFER_ENDS, holidayOfferLive } from './holiday'

type Row = Record<string, unknown>
/** Just enough of the query builder, with holiday_claims' unique keys. */
function fakeDb(seed: Record<string, Row[]> = {}, down = false) {
  const tables: Record<string, Row[]> = { holiday_claims: [], credit_usage: [], projects: [], profiles: [], ...seed }
  const from = (name: string) => {
    const tests: ((r: Row) => boolean)[] = []
    let max = Infinity, head = false, change: Row | null = null
    const q = {
      select: (_c?: string, o?: { head?: boolean }) => ((head = !!o?.head), q),
      eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
      gte: (k: string, v: string) => (tests.push((r) => String(r[k]) >= v), q),
      in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
      limit: (n: number) => ((max = n), q),
      update: (c: Row) => ((change = c), q),
      insert: (row: Row) => {
        const taken = name === 'holiday_claims' && tables[name].some((r) => ['email_hash', 'user_id', 'project_id'].some((k) => r[k] === row[k]))
        if (!taken) tables[name].push({ attempts: 1, paid_at: null, created_at: new Date().toISOString(), ...row })
        return Promise.resolve({ error: taken ? new Error('duplicate') : null })
      },
      then: (done: (x: unknown) => unknown) => {
        if (down) return done({ data: null, count: null, error: new Error('down') })
        const hit = tables[name].filter((r) => tests.every((t) => t(r)))
        if (change) hit.forEach((r) => Object.assign(r, change))
        return done(head ? { count: hit.length, error: null } : { data: hit.slice(0, max), error: null })
      },
    }
    return q
  }
  return { db: { from } as never, tables }
}

const id = (n: number) => `${String(n).padStart(8, '0')}-1111-1111-1111-111111111111`
const person = (n: number, extra: Partial<Claimant> = {}): Claimant => ({ userId: `u${n}`, email: `p${n}@shop.in`, emailConfirmed: true, ip: `10.0.0.${n}`, deviceId: `d${n}`, ...extra })
const projects = Array.from({ length: 9 }, (_, i) => ({ id: id(i + 1), user_id: `u${i + 1}` }))
const fresh = () => fakeDb({ projects: [...projects, { id: id(50), user_id: 'u1' }] })
const at = (iso: string) => (vi.useFakeTimers(), vi.setSystemTime(Date.parse(iso)))
const christmas = () => at('2026-12-25T10:00:00Z')
afterEach(() => vi.useRealTimers())

describe('holiday offer: first project free until 5 January', () => {
  it('runs to the end of 5 January and then stops', () => {
    expect(holidayOfferLive(Date.parse('2027-01-05T23:00:00Z'))).toBe(true)
    expect(holidayOfferLive(HOLIDAY_OFFER_ENDS)).toBe(false)
  })

  it('treats one inbox written different ways as one person', async () => {
    christmas()
    expect(normaliseEmail('Ravi.K+two@GoogleMail.com')).toBe('ravik@gmail.com')
    const { db } = fresh()
    expect(await claimFreeFirstBuild(db, person(1, { email: 'ravik@gmail.com' }), id(1), 100)).toBe(true)
    expect(await claimFreeFirstBuild(db, person(2, { email: 'r.a.v.i.k+x@gmail.com' }), id(2), 100)).toBe(false)
  })

  it('gives one project, lets it retry five times, and charges for any other', async () => {
    christmas()
    const { db } = fresh()
    for (let i = 0; i < 5; i++) expect(await claimFreeFirstBuild(db, person(1), id(1), 0)).toBe(true)
    expect(await claimFreeFirstBuild(db, person(1), id(1), 0)).toBe(false)
    expect(await claimFreeFirstBuild(db, person(1), id(50), 0)).toBe(false)
  })

  it('refuses unconfirmed and throwaway emails, other people’s projects, past builders and late requests', async () => {
    christmas()
    expect(await claimFreeFirstBuild(fresh().db, person(1, { emailConfirmed: false }), id(1), 0)).toBe(false)
    expect(await claimFreeFirstBuild(fresh().db, person(1, { email: 'x@mailinator.com' }), id(1), 0)).toBe(false)
    expect(await claimFreeFirstBuild(fresh().db, person(1), id(2), 0)).toBe(false)
    const built = fakeDb({ projects, credit_usage: [{ user_id: 'u1', reason: 'web-build' }] })
    expect(await claimFreeFirstBuild(built.db, person(1), id(1), 0)).toBe(false)
    expect(await claimFreeFirstBuild(fakeDb({ projects }, true).db, person(1), id(1), 0)).toBe(false)
    at('2027-01-07T00:00:00Z')
    expect(await claimFreeFirstBuild(fresh().db, person(1), id(1), 0)).toBe(false)
  })

  it('limits one per device and three per network address', async () => {
    christmas()
    const { db } = fresh()
    expect(await claimFreeFirstBuild(db, person(1), id(1), 0)).toBe(true)
    expect(await claimFreeFirstBuild(db, person(2, { deviceId: 'd1' }), id(2), 0)).toBe(false)
    for (const n of [3, 4]) expect(await claimFreeFirstBuild(db, person(n, { ip: '10.0.0.1' }), id(n), 0)).toBe(true)
    expect(await claimFreeFirstBuild(db, person(5, { ip: '10.0.0.1' }), id(5), 0)).toBe(false)
  })

  it('locks publishing and downloading until they pay, even after 5 January', async () => {
    christmas()
    const { db, tables } = fresh()
    await claimFreeFirstBuild(db, person(1), id(1), 0)
    at('2027-02-01T00:00:00Z')
    expect(await holidayLocked(db, 'u1')).toBe(true)
    expect(await holidayLocked(db, 'u2')).toBe(false)
    tables.profiles.push({ id: 'u1', plan: 'starter' })
    expect(await holidayLocked(db, 'u1')).toBe(false)
    tables.profiles[0].plan = 'free'
    await markHolidayPaid(db, 'u1')
    expect(await holidayLocked(db, 'u1')).toBe(false)
    expect(await holidayLocked(fakeDb({}, true).db, 'u1')).toBe(false)
  })

  it('covers that project’s pictures for a day, and three plans before it', async () => {
    christmas()
    const { db } = fresh()
    for (let i = 0; i < 3; i++) expect(await claimFreePlan(db, person(1), 0)).toBe(true)
    expect(await claimFreePlan(db, person(1), 0)).toBe(false)
    await claimFreeFirstBuild(db, person(1), id(1), 0)
    expect(await freeFirstBuildAvailable(db, person(1))).toBe(false)
    expect(await holidayPicturesFree(db, 'u1', id(1))).toBe(true)
    at('2026-12-27T10:00:00Z')
    expect(await holidayPicturesFree(db, 'u1', id(1))).toBe(false)
  })
})
