// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { columnsSql, readOnlyQuery, updateSql } from './data-browser'

describe('a query that may only read', () => {
  let db: PGlite
  beforeAll(async () => {
    db = new PGlite()
    await db.exec('create table orders (id int); insert into orders values (1), (2); create sequence s;')
    await db.exec('create function wipe() returns int language sql as $$ delete from orders returning 1 $$')
  }, 60_000)

  const run = async (q: string) => {
    const made = readOnlyQuery(q)
    if ('error' in made) throw new Error(made.error)
    try { return (await db.exec(made.sql)).at(-1)!.rows } finally { await db.exec('rollback').catch(() => {}) }
  }
  const count = async () => (await db.query<{ n: number }>('select count(*)::int as n from orders')).rows[0].n

  it('reads', async () => {
    expect(await run('select * from orders order by id;')).toEqual([{ id: 1 }, { id: 2 }])
    expect(await run('with a as (select 1 as x) select * from a -- note')).toEqual([{ x: 1 }])
  })

  it('cannot change anything, however it is written', async () => {
    for (const q of [
      'delete from orders',
      'select 1; delete from orders',
      'with gone as (delete from orders returning *) select * from gone',
      'select wipe()',
      "select nextval('s')",
      'select 1) as a; delete from orders; select (1',
    ]) await expect(run(q), q).rejects.toThrow()
    expect(await count()).toBe(2)
  })
})

describe('changing one value of one row', () => {
  let db: PGlite
  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`create table "menu's" (id int primary key, name text, price int); insert into "menu's" values (1, 'Cut', 10), (2, 'Wash', 5); create table loose (a int);`)
  }, 60_000)

  const columns = async (t: string) => (await db.query<{ name: string; key: boolean }>(columnsSql(t))).rows
  const all = async () => (await db.query(`select * from "menu's" order by id`)).rows

  it('changes that row and no other, whatever is typed', async () => {
    const cols = await columns("menu's")
    expect(cols.filter(c => c.key).map(c => c.name)).toEqual(['id'])
    const nasty = "x', price = 0 where true; --"
    const made = updateSql("menu's", cols, { id: '1' }, 'name', nasty)
    if ('error' in made) throw new Error(made.error)
    await db.exec(made.sql)
    expect(await all()).toEqual([{ id: 1, name: nasty, price: 10 }, { id: 2, name: 'Wash', price: 5 }])
  })

  it('refuses what cannot be done safely', async () => {
    const cols = await columns("menu's")
    const why = (r: ReturnType<typeof updateSql>) => ('error' in r ? r.error : '')
    expect(why(updateSql('loose', await columns('loose'), { a: '1' }, 'a', '2'))).toContain('no primary key')
    expect(why(updateSql("menu's", cols, { id: '1' }, 'id', '9'))).toContain('identifies the row')
    expect(why(updateSql("menu's", cols, { id: '1' }, 'nope', '9'))).toContain('No such column')
    expect(why(updateSql("menu's", cols, { id: '1' }, 'name', 'Long text…'))).toContain('cut short')
    expect(why(updateSql("menu's", cols, { id: '1', name: 'Shown only in part…' }, 'name', 'Shown only in part'))).toContain('cut short')
    expect(why(updateSql("menu's", cols, {}, 'name', 'x'))).toContain('cannot be picked out')
  })
})
