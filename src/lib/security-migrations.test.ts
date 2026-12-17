import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

// The security scripts run on the real WyberAi database on 7 Dec, replayed on a real Postgres to prove they refuse what they should.
const sql = (name: string) => readFileSync(`supabase/migrations/${name}`, 'utf8')
const ME = '00000000-0000-4000-8000-000000000001'
let db: PGlite
const asUser = async (q: string, role = 'authenticated') => {
  await db.exec(`reset role; set role ${role};`)
  try { return (await db.query(q)).rows } finally { await db.exec('reset role') }
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
    create table public.profiles (id uuid primary key, email text, full_name text, credits int default 30, daily_credits int default 0, plan text default 'free');
    create table public.projects (id serial primary key, name text, custom_domain text, custom_domain_verified boolean default false, is_demo boolean default false);
    create table public.subscriptions (id serial primary key);
    create table public.credit_usage (id serial primary key, amount int);
    create table public.mcp_messages (id serial); create table public.safety_reports (id serial); create table public.ai_employee_waitlist (id serial); create table public.page_views (id serial);
    grant all on all tables in schema public to anon, authenticated, service_role;
    grant usage on all sequences in schema public to anon, authenticated, service_role;
    create function public.add_daily_credits() returns void language sql security definer as $$ update public.profiles set credits = credits + 5 $$;
    insert into public.profiles (id, email, full_name) values ('${ME}', 'me@x.com', 'Me');
    insert into public.projects (name) values ('p');
  `)
  await db.exec(sql('20261207120000_protect_money_columns.sql'))
  await db.exec(sql('20261207140000_lock_functions_and_open_inserts.sql'))
  await db.exec(sql('20261207140000_lock_functions_and_open_inserts.sql'))
}, 60_000)

describe('money guards', () => {
  it('a user cannot give themselves credits or a plan', async () => {
    await expect(asUser(`update profiles set credits = 999999`)).rejects.toThrow(/credits/)
    await expect(asUser(`update profiles set plan = 'pro'`)).rejects.toThrow(/plan/)
    await expect(asUser(`delete from profiles`)).rejects.toThrow()
  })
  it('a user can still change their name', async () => {
    expect(await asUser(`update profiles set full_name = 'New' returning full_name`)).toEqual([{ full_name: 'New' }])
  })
  it('the server can still change credits', async () => {
    expect(await asUser(`update profiles set credits = 40 returning credits`, 'service_role')).toEqual([{ credits: 40 }])
  })
  it('a new self-made row never starts rich', async () => {
    const r = await asUser(`insert into profiles (id, credits, plan) values ('00000000-0000-4000-8000-000000000002', 5000, 'pro') returning credits, plan`)
    expect(r).toEqual([{ credits: 30, plan: 'free' }])
  })
  it('only the server can mark a domain verified, and a changed domain is unverified', async () => {
    await expect(asUser(`update projects set custom_domain_verified = true`)).rejects.toThrow(/verified/)
    await asUser(`update projects set custom_domain = 'a.com', custom_domain_verified = true`, 'service_role')
    expect(await asUser(`update projects set custom_domain = 'victim.com' returning custom_domain_verified`)).toEqual([{ custom_domain_verified: false }])
  })
})

describe('locked functions and records', () => {
  it('nobody but the server can run the credit function', async () => {
    await expect(asUser(`select add_daily_credits()`, 'anon')).rejects.toThrow(/permission denied/)
    await expect(asUser(`select add_daily_credits()`)).rejects.toThrow(/permission denied/)
    await asUser(`select add_daily_credits()`, 'service_role')
  })
  it('users cannot write or delete usage records or subscriptions', async () => {
    await expect(asUser(`insert into credit_usage (amount) values (1)`)).rejects.toThrow(/permission denied/)
    await expect(asUser(`delete from credit_usage`)).rejects.toThrow(/permission denied/)
    await expect(asUser(`insert into subscriptions default values`)).rejects.toThrow(/permission denied/)
  })
})
