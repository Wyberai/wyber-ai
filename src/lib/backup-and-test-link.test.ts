import { describe, it, expect, beforeAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { backupRows, MAX_ROWS } from './db-backup'
import { testKey, validTestKey, testPath, isProjectId } from './test-link'

let db: PGlite
const run = async (q: string) => (await db.query(q)).rows
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create table customers (id serial, name text); insert into customers (name) values ('Asha'), ('Ravi');
    create table "odd ""name""" (v int); insert into "odd ""name""" values (1);
    create table big (n int); insert into big select generate_series(1, ${MAX_ROWS + 5});`)
}, 60_000)

describe('database copy', () => {
  it('takes every public table, including awkwardly named ones', async () => {
    const b = await backupRows(run)
    expect(b.tables.customers.rows).toHaveLength(2)
    expect(b.tables['odd "name"'].total).toBe(1)
    expect(b.skipped).toEqual([])
  })
  it('says when a table is cut off', async () => {
    const b = await backupRows(run)
    expect(b.tables.big).toMatchObject({ total: MAX_ROWS + 5, truncated: true })
    expect(b.tables.big.rows).toHaveLength(MAX_ROWS)
  })
  it('lists a table it could not read instead of failing', async () => {
    const b = await backupRows(async q => { if (/from public\."customers"/.test(q)) throw new Error('no'); return run(q) })
    expect(b.skipped).toEqual(['customers'])
  })
  it('only ever reads', async () => {
    const seen: string[] = []
    await backupRows(async q => { seen.push(q); return run(q) })
    for (const q of seen) expect(q.trim().toLowerCase()).toMatch(/^select /)
  })
})

describe('private test link', () => {
  it('works only for its own project', () => {
    process.env.MCP_INTERNAL_SECRET = 'test-secret'
    const a = '00000000-0000-4000-8000-000000000001'
    const key = testKey(a)!
    expect(validTestKey(a, key)).toBe(true)
    expect(validTestKey('00000000-0000-4000-8000-000000000002', key)).toBe(false)
    expect(validTestKey(a, 'nope')).toBe(false)
    expect(testPath(a, key)).toContain(key)
    expect(isProjectId('../etc')).toBe(false)
  })
  it('is off when the server has no secret', () => {
    delete process.env.MCP_INTERNAL_SECRET; delete process.env.CRON_SECRET
    expect(testKey('x')).toBeNull()
  })
})
