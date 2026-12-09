// @vitest-environment node
// The owner console's lock, run on a real database engine: the owner sees every customer, a customer sees nobody, and a
// paused customer really loses access to their saved data.
import { describe, it, expect, beforeAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { OWNER_SQL } from './owner-sql'
import { renderSaas } from './render'
import { LOGIN_SQL } from '../login-kit/schema'
import { SUPABASE_STUB } from '../login-kit/fake-supabase'

const OWNER = '00000000-0000-0000-0000-000000000001'
const CUSTOMER = '00000000-0000-0000-0000-000000000002'
const FAKE = '00000000-0000-0000-0000-000000000003'

describe('the owner console is locked by the database', () => {
  const db = new PGlite()
  const as = async <T,>(uid: string, sql: string): Promise<T[]> => {
    await db.exec(`reset role; select set_config('request.uid', '${uid}', false); set role authenticated;`)
    try { return (await db.query<T>(sql)).rows } finally { await db.exec('reset role') }
  }

  beforeAll(async () => {
    await db.exec(SUPABASE_STUB)
    await db.exec(`alter table auth.users add column created_at timestamptz default now(), add column last_sign_in_at timestamptz, add column email_confirmed_at timestamptz;`)
    await db.exec(LOGIN_SQL)
    await db.exec(OWNER_SQL)
    await db.exec(OWNER_SQL) // safe to run again
    await db.exec(`insert into auth.users (id, email, email_confirmed_at) values ('${OWNER}', 'me@company.com', now()), ('${CUSTOMER}', 'gym@one.com', now()), ('${FAKE}', 'ME@company.com ', null);
      insert into public.platform_owners (email) values ('me@company.com');`)
  }, 60_000)

  it('shows the owner every customer', async () => {
    const rows = await as<{ email: string; status: string; plan: string }>(OWNER, 'select * from public.owner_customers()')
    expect(rows.map(r => r.email)).toContain('gym@one.com')
    expect(rows.find(r => r.email === 'gym@one.com')).toMatchObject({ status: 'active', plan: 'free' })
  })

  it('refuses a customer, an unconfirmed look-alike and direct table reads', async () => {
    await expect(as(CUSTOMER, 'select * from public.owner_customers()')).rejects.toThrow(/Only the owner/)
    await expect(as(FAKE, 'select * from public.owner_customers()')).rejects.toThrow(/Only the owner/)
    await expect(as(CUSTOMER, `select public.owner_set_customer('${CUSTOMER}', 'pro', 'active', null)`)).rejects.toThrow(/Only the owner/)
    await expect(as(CUSTOMER, 'select * from public.platform_owners')).rejects.toThrow(/permission denied/)
    await expect(as(CUSTOMER, `insert into public.platform_owners (email) values ('gym@one.com')`)).rejects.toThrow(/permission denied/)
  })

  it('pausing stops a customer reading or saving, and resuming gives it back', async () => {
    await as(CUSTOMER, `insert into public.wyber_saved_data (user_id, key, value) values ('${CUSTOMER}', 'items', '[]')`)
    await as(OWNER, `select public.owner_set_customer('${CUSTOMER}', 'free', 'paused', null)`)
    expect(await as(CUSTOMER, 'select * from public.wyber_saved_data')).toEqual([])
    await expect(as(CUSTOMER, `insert into public.wyber_saved_data (user_id, key, value) values ('${CUSTOMER}', 'more', '1')`)).rejects.toThrow(/row-level security/)
    await as(OWNER, `select public.owner_set_customer('${CUSTOMER}', 'free', 'active', null)`)
    expect(await as(CUSTOMER, 'select * from public.wyber_saved_data')).toHaveLength(1)
  })
})

describe('where the console sits in a build', () => {
  it("is not in any customer's menu, and ships with its database script", async () => {
    const { renderProductApp } = await import('./render-product')
    const shell = renderProductApp({ appName: 'Gym', tagline: '', homeIntro: '', entities: [], metrics: [] })
    expect(shell).not.toContain("label: 'Overview'")
    expect(shell).toContain('href="#/app/owner"')
    expect(shell).toContain("view === 'owner' ? <AdminPage />")
    expect(typeof renderSaas).toBe('function')
  })
})
