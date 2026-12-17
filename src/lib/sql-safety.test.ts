import { describe, it, expect } from 'vitest'
import { splitStatements, sqlRisks, riskMessage } from './sql-safety'

const BUILDER_SQL = `
create table if not exists items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  title text not null
);
alter table items enable row level security;
drop policy if exists "Users manage own items" on items;
create policy "Users manage own items" on items for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
alter table items add column if not exists done boolean default false;
create index if not exists items_user on items(user_id);
insert into items (title) values ('a; b');
`

describe('splitting', () => {
  it('does not split inside quotes, dollar bodies or comments, and drops comments', () => {
    const parts = splitStatements(`select 'a;b'; -- c; d\ncreate function f() returns int as $$ begin return 1; end $$ language plpgsql; /* x; y */ select 2;`)
    expect(parts).toHaveLength(3)
    expect(parts[0]).toBe("select 'a;b'")
    expect(parts[1]).toContain('return 1; end')
  })
})

describe('what a build may run on its own', () => {
  it('lets the ordinary additive SQL a build writes through, including drop policy if exists', () => {
    expect(sqlRisks(BUILDER_SQL)).toEqual([])
  })
  it('holds back anything that destroys data, in plain words', () => {
    const r = sqlRisks(`drop table if exists public.orders cascade; truncate table notes; delete from notes; update notes set done = true; alter table notes drop column body, drop column "extra"; alter table notes alter column n type text;`)
    expect(r.map(x => x.reason)).toEqual([
      'Deletes the table "orders" and every record in it.',
      'Empties the table "notes": every record is deleted.',
      'Deletes every record in "notes", with no condition.',
      'Changes every record in "notes", with no condition.',
      'Removes the column "body" from "notes" and everything stored in it.',
      'Removes the column "extra" from "notes" and everything stored in it.',
      'Changes the type of "n" in "notes", which can lose or reject existing values.',
    ])
    expect(r.every(x => x.kind === 'destroys-data')).toBe(true)
  })
  it('allows a delete or update that has a condition', () => {
    expect(sqlRisks(`delete from notes where id = 1; update notes set done = true where id = 2;`)).toEqual([])
  })
  it('holds back statements that weaken protection', () => {
    const r = sqlRisks(`alter table notes disable row level security; create policy "w" on notes for all using (true); grant insert on notes to anon;`)
    expect(r.map(x => x.kind)).toEqual(['weakens-security', 'weakens-security', 'weakens-security'])
  })
  it('allows a read-everything policy, which is how public data is shared', () => {
    expect(sqlRisks(`create policy "read" on posts for select using (true);`)).toEqual([])
  })
  it('holds back changes to the sign-in or storage system', () => {
    expect(sqlRisks(`delete from auth.users where id = 1;`).length).toBeGreaterThan(0)
    expect(sqlRisks(`alter table auth.users drop column email;`).length).toBeGreaterThan(0)
    expect(sqlRisks(`truncate storage.objects;`).length).toBeGreaterThan(0)
  })
  it('the held-back message says nothing was changed and what to do', () => {
    const m = riskMessage(sqlRisks('drop table orders;'))
    expect(m).toContain('Deletes the table "orders"')
    expect(m).toMatch(/Nothing in your database was changed/)
    expect(m).toMatch(/back up/)
  })
})

describe('saving a copy before a risky change', () => {
  const FIXED = new Date('2026-12-09T15:30:00Z')
  it('names the tables whose records a change could destroy', async () => {
    const { affectedTables } = await import('./sql-safety')
    const risks = sqlRisks('drop table orders; delete from customers; alter table items drop column note; update tickets set a = 1; create policy "p" on t for all using (true);')
    expect(affectedTables(risks).sort()).toEqual(['customers', 'items', 'orders', 'tickets'])
  })
  it('writes a script that copies each into the wyber_backup schema first, and skips a table that is not there', async () => {
    const { backupFirstSql } = await import('./sql-safety')
    const out = backupFirstSql(sqlRisks('drop table orders;'), FIXED)
    expect(out).toContain('create schema if not exists wyber_backup;')
    expect(out).toContain('create table wyber_backup."orders_202612091530" as table public."orders"')
    expect(out).toContain(`to_regclass('public."orders"') is not null`)
  })
  it('has nothing to save for a change that only weakens protection, or names an odd table', async () => {
    const { backupFirstSql } = await import('./sql-safety')
    expect(backupFirstSql(sqlRisks('alter table t disable row level security;'))).toBe('')
    expect(backupFirstSql(sqlRisks(`drop table "we'ird;name";`))).toBe('')
  })
  it('tells the person what the copy is and is not', () => {
    const msg = riskMessage(sqlRisks('drop table orders;'))
    expect(msg).toMatch(/saving a copy of the affected tables inside your own database/)
    expect(msg).toMatch(/not a full backup/)
    expect(riskMessage(sqlRisks('alter table t disable row level security;'))).toMatch(/Back up your data first/)
  })
})
