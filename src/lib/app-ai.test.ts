// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { clampDaily, MAX_DAILY } from './app-ai'

describe('AI inside an app', () => {
  it('keeps the daily limit within bounds', () => {
    expect([clampDaily(0), clampDaily('7'), clampDaily(10 ** 9), clampDaily('x')]).toEqual([100, 7, MAX_DAILY, 100])
  })

  it('charges one credit for each block of answers, and stops when off or out of credit', async () => {
    const db = new PGlite()
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table profiles (id uuid primary key, credits int, updated_at timestamptz);
      create table projects (id uuid primary key, user_id uuid);
      create table credit_usage (user_id uuid, amount int, reason text, credits_before int, credits_after int);`)
    await db.exec(readFileSync('supabase/migrations/20261231110000_app_ai.sql', 'utf8'))
    const u = '00000000-0000-0000-0000-000000000001', p = '00000000-0000-0000-0000-000000000002'
    await db.exec(`insert into profiles values ('${u}', 2, now()); insert into projects values ('${p}', '${u}'); insert into project_app_ai (project_id) values ('${p}')`)
    const take = async () => (await db.query<{ r: string }>(`select app_ai_take('${p}', 3) as r`)).rows[0].r
    expect(await take()).toBe('off')
    await db.exec('update project_app_ai set enabled = true')
    const results = []
    for (let i = 0; i < 7; i++) results.push(await take())
    expect(results).toEqual(['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'no-credit'])
    expect((await db.query('select credits from profiles')).rows).toEqual([{ credits: 0 }])
    expect((await db.query('select * from credit_usage')).rows).toHaveLength(2)
  }, 60_000)
})
