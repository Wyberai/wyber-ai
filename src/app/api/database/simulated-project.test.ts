// @vitest-environment node
// The owner's database features, run through their real routes against a stand-in project: a Postgres in memory answers in
// place of Supabase's management service. Each is made to succeed and to fail. No real project is touched.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { NextRequest } from 'next/server'

const state = vi.hoisted(() => ({ db: null as any, connected: true, refuse: '' as string, installed: [] as string[] }))

vi.mock('@/lib/supabase/server', () => {
  const project = {
    files: { 'supabase/functions/new-order/index.ts': { content: 'async function handle(req: Request) { return new Response("ok") }' }, 'supabase/functions/broken/index.ts': { content: 'Deno.serve(() => new Response())' } },
    published_url: 'https://wyberai.com/app/demo',
  }
  const chain: any = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: project }) }
  return {
    createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'owner' } } }) } }),
    createServiceClient: () => ({ from: () => chain }),
  }
})
vi.mock('@/lib/rls-scan-project', () => ({
  getAnonConnector: async () => (state.connected ? { url: 'https://standin.supabase.co', anonKey: 'anon', ref: 'standin' } : null),
  getMgmtToken: async () => 'token',
}))
vi.mock('@/lib/platform-ref', () => ({ platformRef: () => 'ours' }))
vi.mock('@/lib/supabase-management', () => {
  const run = async (_t: string, _r: string, sql: string) => {
    if (state.refuse) throw new Error(state.refuse)
    try {
      const results = await state.db.exec(sql.replace(/create extension if not exists pg_(net|cron);\n/g, ''))
      return [...results].reverse().find((r: any) => r.fields.length)?.rows ?? []
    } catch (e) {
      // Each real request has its own connection; this one is shared, so a failed transaction is cleared.
      await state.db.exec('rollback').catch(() => {})
      throw e
    }
  }
  return {
    runSql: run,
    projectLogs: async () => { if (state.refuse) throw new Error(state.refuse); return [{ timestamp: 1, event_message: 'function booted' }] },
    setProjectSecrets: async () => { if (state.refuse) throw new Error(state.refuse) },
    deployEdgeFunction: async (_t: string, _r: string, fn: { slug: string }) => { if (state.refuse) throw new Error(state.refuse); state.installed.push(fn.slug) },
  }
})

const rows = await import('./rows/route')
const functions = await import('../projects/[id]/server-functions/route')
const connections = await import('../projects/[id]/user-connections/route')

const post = (body: unknown, method = 'POST') => new NextRequest('http://localhost/x', { method, body: JSON.stringify(body) })
const get = (query = '') => new NextRequest(`http://localhost/x?projectId=p${query}`)
const params = { params: Promise.resolve({ id: 'p' }) }
const seen: string[] = []
async function answer(what: string, res: Response) {
  const body = await res.json()
  seen.push(`${what} -> ${res.status} ${body.error ?? (body.works ? 'works' : JSON.stringify(body).slice(0, 90))}`)
  return { status: res.status, ...body }
}

beforeAll(async () => {
  for (const [k, v] of Object.entries({ NEXT_PUBLIC_DATA_BROWSER: 'on', NEXT_PUBLIC_DATA_EDIT: 'on', NEXT_PUBLIC_DATA_TRY: 'on', NEXT_PUBLIC_DATA_LOGS: 'on', NEXT_PUBLIC_SERVER_CODE: 'on', APP_FUNCTION_SECRET: 'x'.repeat(32), NEXT_PUBLIC_USER_CONNECTIONS: 'on' })) vi.stubEnv(k, v)
  state.db = new PGlite()
  await state.db.exec(`create role anon; create role authenticated; create schema net; create schema cron; create schema auth; create table auth.users (id uuid primary key);
    create table cron.job (jobid serial, jobname text unique, schedule text, command text);
    create function cron.schedule(n text, s text, c text) returns int language sql as $$ insert into cron.job (jobname, schedule, command) values (n, s, c) on conflict (jobname) do update set schedule = s returning jobid $$;
    create function cron.unschedule(i int) returns boolean language sql as $$ delete from cron.job where jobid = i returning true $$;
    create function net.http_post(url text, headers jsonb, body jsonb) returns bigint language sql as $$ select 1::bigint $$;
    create table orders (id int primary key, note text); insert into orders values (1, 'first'), (2, repeat('long ', 100));
    create table loose (a text); insert into loose values ('x')`)
}, 60_000)

afterAll(() => { console.log('\n' + seen.join('\n') + '\n'); vi.unstubAllEnvs() })

describe('the owner’s database, succeeding', () => {
  it('lists, edits, tries and reads logs', async () => {
    expect((await answer('List tables', await rows.GET(get()))).status).toBe(200)
    expect((await answer('Edit a value', await rows.PATCH(post({ projectId: 'p', table: 'orders', row: { id: '1', note: 'first' }, column: 'note', value: "it's changed" }, 'PATCH')))).status).toBe(200)
    expect((await answer('Try a good change', await rows.POST(post({ projectId: 'p', trial: true, query: 'alter table orders add column paid boolean' })))).works).toBe(true)
    expect((await state.db.query("select column_name from information_schema.columns where table_name = 'orders' and column_name = 'paid'")).rows).toHaveLength(0)
    expect((await answer('Function logs', await rows.GET(get('&logs=functions')))).status).toBe(200)
  })

  it('installs server code and runs it on a timer and on new rows', async () => {
    for (const body of [{ action: 'install', name: 'new-order' }, { action: 'schedule', name: 'new-order', every: 'daily' }, { action: 'on-new-row', name: 'new-order', table: 'orders' }, { action: 'stop-new-row', name: 'new-order' }, { action: 'unschedule', name: 'new-order' }]) {
      expect((await answer(`Server code: ${body.action}`, await functions.POST(post(body), params))).status, body.action).toBe(200)
    }
    expect((await answer('Calendar connections: install', await connections.POST(post({ clientId: 'id', clientSecret: 'secret' }), params))).status).toBe(200)
    expect(state.installed).toEqual(['new-order', 'connect-google'])
  })
})

describe('the owner’s database, failing', () => {
  it('says why in words', async () => {
    const edit = (row: object, column = 'note', table = 'orders') => rows.PATCH(post({ projectId: 'p', table, row, column, value: 'z' }, 'PATCH'))
    expect((await answer('Edit a row that has gone', await edit({ id: '99' }))).status).toBe(409)
    expect((await answer('Edit a table with no key', await edit({ a: 'x' }, 'a', 'loose'))).status).toBe(400)
    expect((await answer('Edit a long value', await edit({ id: '2', note: 'long long…' }))).status).toBe(400)
    expect((await answer('Try a bad change', await rows.POST(post({ projectId: 'p', trial: true, query: 'alter table nothing add column x int' })))).status).toBe(400)
    expect((await answer('Try one that commits', await rows.POST(post({ projectId: 'p', trial: true, query: 'delete from orders; commit' })))).status).toBe(400)
    expect((await state.db.query('select count(*)::int as n from orders')).rows).toEqual([{ n: 2 }])
    expect((await answer('Install code that starts its own server', await functions.POST(post({ action: 'install', name: 'broken' }), params))).status).toBe(400)
    expect((await answer('Run on a missing table', await functions.POST(post({ action: 'on-new-row', name: 'new-order', table: 'nope' }), params))).status).toBe(404)
    expect((await answer('Calendar with no secret', await connections.POST(post({ clientId: 'id' }), params))).status).toBe(400)
  })

  it('passes on Supabase refusing', async () => {
    state.refuse = 'Supabase refused the request (401). Connect your database again.'
    for (const [what, res] of [
      ['Refused: list tables', await rows.GET(get())],
      ['Refused: logs', await rows.GET(get('&logs=functions'))],
      ['Refused: edit', await rows.PATCH(post({ projectId: 'p', table: 'orders', row: { id: '1' }, column: 'note', value: 'z' }, 'PATCH'))],
      ['Refused: install code', await functions.POST(post({ action: 'install', name: 'new-order' }), params)],
      ['Refused: calendar install', await connections.POST(post({ clientId: 'id', clientSecret: 's' }), params)],
    ] as const) {
      const got = await answer(what, res)
      expect(got.status, what).toBeGreaterThanOrEqual(400)
      expect(got.error, what).toBeTruthy()
    }
    state.refuse = ''
  })

  it('asks for a connection when there is none', async () => {
    state.connected = false
    expect((await answer('Not connected: tables', await rows.GET(get()))).status).toBe(409)
    expect((await answer('Not connected: server code', await functions.POST(post({ action: 'install', name: 'new-order' }), params))).status).toBe(409)
    state.connected = true
  })
})
