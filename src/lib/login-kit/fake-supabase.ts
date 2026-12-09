// Test helper only: a stand-in for a customer's Supabase (sign-up, sign-in and the one table), backed by real Postgres so the real
// row-level security rules decide what each signed-in person may do. Not imported by the app.
import { PGlite } from '@electric-sql/pglite'
import { LOGIN_SQL } from './schema'

export const SUPABASE_STUB = `
create role anon nologin; create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, password text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
`

type Row = { user_id: string; key: string; value: string }

export async function fakeSupabase(options: { withoutTable?: boolean } = {}) {
  const db = new PGlite()
  await db.exec(SUPABASE_STUB)
  if (!options.withoutTable) await db.exec(LOGIN_SQL)
  let down = false

  // One request at a time: the signed-in user is a setting on the single connection.
  let line: Promise<unknown> = Promise.resolve()
  const asUser = <T,>(uid: string, work: () => Promise<T>): Promise<T> => {
    const run = line.then(async () => {
      await db.exec(`reset role; select set_config('request.uid', '${uid.replace(/'/g, '')}', false); set role authenticated;`)
      try { return await work() } finally { await db.exec('reset role') }
    })
    line = run.catch(() => undefined)
    return run
  }

  const reply = (status: number, body: unknown) => new Response(body === null ? '' : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  const session = (user: { id: string; email: string }) => ({ access_token: 'user:' + user.id, refresh_token: 'refresh:' + user.id, expires_in: 3600, user })

  const handle = async (url: string, init: RequestInit = {}): Promise<Response> => {
    if (down) throw new Error('offline')
    const { pathname, searchParams } = new URL(url)
    const headers = (init.headers ?? {}) as Record<string, string>
    const body = init.body ? JSON.parse(String(init.body)) : null
    if (pathname === '/auth/v1/signup') {
      const made = await db.query<{ id: string; email: string }>('insert into auth.users (email, password) values ($1, $2) on conflict (email) do nothing returning id, email', [body.email, body.password])
      return made.rows[0] ? reply(200, session(made.rows[0])) : reply(400, { msg: 'User already registered' })
    }
    if (pathname === '/auth/v1/token') {
      const found = await db.query<{ id: string; email: string }>('select id, email from auth.users where email = $1 and password = $2', [body.email, body.password])
      return found.rows[0] ? reply(200, session(found.rows[0])) : reply(400, { error_description: 'Invalid login credentials' })
    }
    if (pathname === '/auth/v1/logout') return reply(200, null)
    if (pathname !== '/rest/v1/wyber_saved_data') return reply(404, null)
    if (options.withoutTable) return reply(404, { code: 'PGRST205' })
    const uid = (headers.Authorization ?? '').replace('Bearer user:', '')
    if (!uid) return reply(401, { code: '42501' })
    const method = init.method ?? 'GET'
    return asUser(uid, async () => {
      if (method === 'GET') return reply(200, (await db.query('select key, value from wyber_saved_data')).rows)
      if (method === 'DELETE') {
        await db.query('delete from wyber_saved_data where key = $1', [searchParams.get('key')!.replace(/^eq\./, '')])
        return reply(200, null)
      }
      try {
        for (const row of body as Row[]) {
          await db.query('insert into wyber_saved_data (user_id, key, value) values ($1, $2, $3) on conflict (user_id, key) do update set value = excluded.value', [row.user_id, row.key, row.value])
        }
        return reply(201, null)
      } catch { return reply(403, { code: '42501' }) }
    })
  }

  return {
    fetch: handle,
    handle,
    setDown(value: boolean) { down = value },
    rows: async () => (await db.query<Row>('select user_id, key, value from wyber_saved_data')).rows,
  }
}
