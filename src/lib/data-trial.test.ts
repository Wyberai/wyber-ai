// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { trialSql } from './data-browser'

const run = (s: string) => trialSql(s) as { sql?: string; error?: string }

describe('trying a database change', () => {
  it('leaves nothing behind', async () => {
    const db = new PGlite()
    await db.exec('create table t (a int); insert into t values (1)')
    const made = run("update t set a = 2; alter table t add column b text default 'commit; end'")
    await db.exec(made.sql!)
    expect((await db.query('select * from t')).rows).toEqual([{ a: 1 }])
  }, 60_000)
  it('refuses anything that could make it stick', () => {
    for (const s of ['update t set a=2; commit', "select 'x'; COMMIT;", 'end; drop table t', 'do $$ begin end $$', "select E'\\''; commit; --'", 'select 1 /* open; commit', 'rollback; delete from t', 'select case when true then 1 end; end']) {
      expect(run(s).error, s).toBeTruthy()
    }
  })
  it('reads quotes and comments the way the database does', () => {
    for (const s of ["select $a1$'$a1$; commit; delete from t; --'", 'select 1 as case; end; delete from t', "select 1 as a$$; commit; --$$", 'select 1; --x\rcommit; delete from t', 'select $ ; commit']) {
      expect(run(s).error, JSON.stringify(s)).toBeTruthy()
    }
    expect(run("select $a1$'; commit;$a1$, 'it''s; end', 1 as \"a;commit\"").sql).toBeTruthy()
    expect(run('select case when true then 1 end as case').sql).toBeTruthy()
  })
  it('allows ordinary words', () => {
    expect(run("update t set a = case when a > 1 then 2 else 3 end where b = 'begin'").sql).toBeTruthy()
    expect(run('create function f() returns int language plpgsql as $$ begin return 1; end $$').sql).toBeTruthy()
  })
})
