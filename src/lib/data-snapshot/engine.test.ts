import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { dollarQuote, planRestore, readSchema, restoreSnapshot, takeSnapshot, type Run } from './engine'

// A real Postgres (in memory) behind the same "run SQL" function the engine uses against Supabase.
let db: PGlite
const run: Run = async sql => {
  const r = await db.query(sql)
  return r.rows as Record<string, unknown>[]
}
const rows = async (sql: string) => (await db.query(sql)).rows as Record<string, unknown>[]

beforeEach(async () => {
  db = new PGlite()
  await db.exec(`
    create table customers (id serial primary key, name text not null, note text, big bigint, prefs jsonb, created timestamptz default now());
    create table orders (id bigint generated always as identity primary key, customer_id int not null references customers(id), total numeric(12,2) not null, label text);
    create table totals (a int, b int, sum int generated always as (a + b) stored);
    create table log_lines (line text);
    create table empty_one (id int primary key);
    insert into customers (name, note, big, prefs) values
      ('Asha', 'she said "hi" and it''s $tag$ odd', 9007199254740993, '{"vip": true, "tags": ["a","b"]}'),
      ('Ravi', null, 123, null),
      ('Meera', E'two\nlines', -5, '[]');
    insert into orders (customer_id, total, label) values (1, 199.50, 'burger'), (1, 40.00, null), (3, 0.10, 'shake');
    insert into totals (a, b) values (1, 2), (10, 20);
    insert into log_lines values ('first'), ('second'), ('first');
  `)
})
afterEach(async () => { await db.close() })

const dump = async () => ({
  customers: await rows('select * from customers order by id'),
  orders: await rows('select * from orders order by id'),
  totals: await rows('select * from totals order by a'),
  log: await rows('select * from log_lines order by line'),
})

describe('reading the schema', () => {
  it('finds tables, keys, references, generated and identity columns', async () => {
    const s = await readSchema(run)
    const by = Object.fromEntries(s.map(t => [t.name, t]))
    expect(Object.keys(by).sort()).toEqual(['customers', 'empty_one', 'log_lines', 'orders', 'totals'])
    expect(by.orders.refs).toEqual(['customers'])
    expect(by.orders.pk).toEqual(['id'])
    expect(by.orders.columns.find(c => c.name === 'id')).toMatchObject({ identityAlways: true, hasSeq: true })
    expect(by.totals.columns.find(c => c.name === 'sum')?.generated).toBe(true)
    expect(by.customers.columns.find(c => c.name === 'id')?.hasSeq).toBe(true)
  })
})

describe('taking a snapshot', () => {
  it('copies every table, keeps numbers exact, and records nothing it cannot hold', async () => {
    const snap = await takeSnapshot(run, { label: 'before launch' })
    expect(snap.skipped).toEqual([])
    const customers = snap.tables.find(t => t.meta.name === 'customers')!
    expect(customers.rows).toHaveLength(3)
    // 2^53 + 1 survives because rows are kept as text
    expect(customers.rows[0]).toContain('9007199254740993')
    expect(snap.tables.find(t => t.meta.name === 'empty_one')!.rows).toEqual([])
    expect(snap.label).toBe('before launch')
  })
})

describe('restoring', () => {
  it('puts every table back exactly, including awkward text, nulls, json, big numbers and generated columns', async () => {
    const before = await dump()
    const snap = await takeSnapshot(run)
    await db.exec(`delete from orders; update customers set name = 'changed'; insert into customers (name) values ('New one'); delete from log_lines; update totals set a = 99;`)
    const res = await restoreSnapshot(run, snap)
    expect(res).toMatchObject({ ok: true })
    expect(await dump()).toEqual(before)
  })

  it('moves sequences on, so the next new row does not collide with a restored one', async () => {
    const snap = await takeSnapshot(run)
    await db.exec(`insert into customers (name) values ('later'), ('later2')`)
    await restoreSnapshot(run, snap)
    await db.exec(`insert into customers (name) values ('after restore')`)
    const ids = (await rows('select id from customers order by id')).map(r => r.id)
    expect(ids).toEqual([1, 2, 3, 4])
    await db.exec(`insert into orders (customer_id, total) values (1, 5)`)
    expect((await rows('select max(id)::int as m from orders'))[0].m).toBe(4)
  })

  it('leaves no staging tables behind', async () => {
    await restoreSnapshot(run, await takeSnapshot(run))
    const left = await rows(`select relname from pg_class where relname like 'wyber\\_stage\\_%'`)
    expect(left).toEqual([])
  })

  it('does not touch tables that were not in the snapshot', async () => {
    const snap = await takeSnapshot(run)
    snap.tables = snap.tables.filter(t => t.meta.name === 'log_lines')
    await db.exec(`insert into log_lines values ('keep me'); update customers set name = 'untouched'`)
    const res = await restoreSnapshot(run, snap)
    expect(res.ok).toBe(true)
    expect((await rows(`select name from customers where id = 1`))[0].name).toBe('untouched')
    expect((await rows('select count(*)::int as n from log_lines'))[0].n).toBe(3)
  })

  it('is all-or-nothing inside the swap: a table that fails after an earlier one was replaced undoes both', async () => {
    const snap = await takeSnapshot(run)
    // customers is swapped first; orders then breaks a rule added after the snapshot, so the same statement fails after customers changed
    await db.exec(`update customers set name = 'current'; alter table orders add constraint big_orders_only check (total > 1000) not valid;`)
    const res = await restoreSnapshot(run, snap)
    expect(res.ok).toBe(false)
    expect(res.message).toMatch(/left as it was/)
    expect((await rows(`select name from customers where id = 1`))[0].name).toBe('current')
    expect((await rows('select count(*)::int as n from orders'))[0].n).toBe(3)
    expect((await rows(`select count(*)::int as n from pg_class where relname like 'wyber\\_stage\\_%'`))[0].n).toBe(0)
  })

  it('stops while loading, before touching anything, when the snapshot cannot fit the table any more', async () => {
    const snap = await takeSnapshot(run)
    await db.exec(`update customers set name = 'current'; alter table log_lines add column required text not null default 'x'; alter table log_lines alter column required drop default;`)
    // restoring log_lines now cannot satisfy the new NOT NULL column, after customers would already have been swapped
    const res = await restoreSnapshot(run, snap)
    expect(res.ok).toBe(false)
    expect(res.message).toMatch(/left as it was/)
    expect((await rows(`select name from customers where id = 1`))[0].name).toBe('current')
    expect((await rows(`select count(*)::int as n from pg_class where relname like 'wyber\\_stage\\_%'`))[0].n).toBe(0)
  })

  it('refuses, changing nothing, when a table outside the snapshot points at one it would replace', async () => {
    const snap = await takeSnapshot(run)
    snap.tables = snap.tables.filter(t => t.meta.name === 'customers')
    const plan = await planRestore(run, snap)
    expect(plan.ok).toBe(false)
    expect(plan.problems[0]).toMatch(/"orders" is not part of this snapshot/)
    await db.exec(`update customers set name = 'current'`)
    const res = await restoreSnapshot(run, snap)
    expect(res.ok).toBe(false)
    expect((await rows(`select name from customers where id = 1`))[0].name).toBe('current')
  })

  it('warns about a table or columns that changed since, and skips a table that is gone', async () => {
    const snap = await takeSnapshot(run)
    await db.exec(`drop table empty_one; alter table log_lines add column extra int; alter table customers drop column note;`)
    const plan = await planRestore(run, snap)
    expect(plan.ok).toBe(true)
    expect(plan.lines.find(l => l.table === 'empty_one')?.action).toBe('missing')
    expect(plan.warnings.join(' ')).toMatch(/note/)
    expect(plan.warnings.join(' ')).toMatch(/extra/)
  })

  it('orders parents before children', async () => {
    const plan = await planRestore(run, await takeSnapshot(run))
    expect(plan.order.indexOf('customers')).toBeLessThan(plan.order.indexOf('orders'))
  })

  it('reports counts now versus in the snapshot', async () => {
    const snap = await takeSnapshot(run)
    await db.exec(`delete from log_lines`)
    const plan = await planRestore(run, snap)
    expect(plan.lines.find(l => l.table === 'log_lines')).toMatchObject({ now: 0, inSnapshot: 3, action: 'replace' })
  })
})

describe('dollarQuote', () => {
  it('picks a tag that is not in the text', () => {
    const t = dollarQuote('has $wyb$ inside')
    expect(t.startsWith('$wybx$')).toBe(true)
    expect(t.endsWith('$wybx$')).toBe(true)
  })
})

import { cleanupStaging } from './engine'
describe('cleanupStaging', () => {
  it('removes only our staging tables, never anything else', async () => {
    await db.exec(`create table wyber_stage_abc123_0 (x int); create table wyber_stage_abc123_1 (x int); create table my_stage_notes (x int);`)
    expect(await cleanupStaging(run)).toBe(2)
    const names = (await rows(`select relname from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace order by relname`)).map(r => r.relname)
    expect(names).toContain('my_stage_notes')
    expect(names).not.toContain('wyber_stage_abc123_0')
  })
  it('a restore clears leftovers from an earlier interrupted one first', async () => {
    const snap = await takeSnapshot(run)
    await db.exec(`create table wyber_stage_dead01_0 (x int)`)
    expect((await restoreSnapshot(run, snap)).ok).toBe(true)
    expect((await rows(`select count(*)::int as n from pg_class where relname like 'wyber\\_stage\\_%'`))[0].n).toBe(0)
  })
})
