// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { appFunctions, callKey, installable, newRowSql, scheduleSql, stopNewRowSql } from './app-server-functions'

afterEach(() => vi.unstubAllEnvs())
const target = { url: 'https://abc.supabase.co/', anonKey: 'anon', key: 'k' }

describe('server code in an app', () => {
  it('finds only properly named functions, never the payment ones', () => {
    const found = appFunctions({
      'supabase/functions/daily-summary/index.ts': { content: 'a' },
      'supabase/functions/payment-webhook/index.ts': { content: 'b' },
      'supabase/functions/Bad Name/index.ts': { content: 'c' },
      'src/App.tsx': { content: 'd' },
    })
    expect(found.map(f => f.name)).toEqual(['daily-summary'])
  })

  it('puts the key check in front, and refuses code that would skip it', () => {
    const ok = installable('async function handle(req: Request) { return new Response("ok") }')
    expect('code' in ok && ok.code).toContain("status: 403")
    expect('error' in installable('export default 1')).toBe(true)
    expect('error' in installable('function handle() {}\nDeno.serve(handle)')).toBe(true)
  })

  it('gives each project its own key', () => {
    vi.stubEnv('APP_FUNCTION_SECRET', 'a-long-enough-secret-value')
    expect(callKey('one')).not.toBe(callKey('two'))
  })

  it('calls the function when a row is added, and stops when told', async () => {
    const db = new PGlite()
    await db.exec(`create role anon; create role authenticated; create schema net; create table calls (url text, body jsonb);
      create function net.http_post(url text, headers jsonb, body jsonb) returns bigint language sql as $$ insert into public.calls values (url, body) returning 1::bigint $$;
      create table "orders" (id int, note text); create table enquiries (id int);`)
    await db.exec(newRowSql(target, 'new-order', 'enquiries').replace('create extension if not exists pg_net;', ''))
    await db.exec(newRowSql(target, 'new-order', 'orders').replace('create extension if not exists pg_net;', ''))
    // Moved to orders: the table it watched first no longer calls it.
    await db.exec('insert into enquiries values (1)')
    await db.exec(`insert into orders values (1, 'it''s here')`)
    const calls = (await db.query<{ url: string; body: { record: { note: string } } }>('select * from calls')).rows
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('https://abc.supabase.co/functions/v1/new-order')
    expect(calls[0].body.record.note).toBe("it's here")
    await db.exec(stopNewRowSql('new-order'))
    await db.exec(`insert into orders values (2, 'x')`)
    expect((await db.query('select * from calls')).rows).toHaveLength(1)
  }, 60_000)

  it('writes a timer that survives quotes in what it is given', () => {
    const sql = scheduleSql({ ...target, key: "a'b" }, 'tidy', 'daily')
    expect(sql).toContain("cron.schedule('wyber_tidy', '0 3 * * *'")
    expect(sql).toContain("''a''''b''")
  })
})
