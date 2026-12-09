import { describe, it, expect, beforeAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { TEAM_SCHEMA_SQL, firstOwnerSql } from './schema'

// Real Postgres, real row-level security, with the few things Supabase provides stood in.
const SUPABASE_STUB = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
`
const U = { owner: '00000000-0000-4000-8000-000000000001', staff: '00000000-0000-4000-8000-000000000002', alice: '00000000-0000-4000-8000-000000000003', bob: '00000000-0000-4000-8000-000000000004', stranger: '00000000-0000-4000-8000-000000000005', unconfirmed: '00000000-0000-4000-8000-000000000006' }
let db: PGlite
const as = async (who: string | null, sql: string) => {
  await db.exec(`reset role; select set_config('request.uid', '${who ?? ''}', false); set role ${who ? 'authenticated' : 'anon'};`)
  try { return (await db.query<Record<string, unknown>>(sql)).rows } finally { await db.exec('reset role') }
}
const refused = (who: string | null, sql: string) => expect(as(who, sql)).rejects.toThrow()

beforeAll(async () => {
  db = new PGlite()
  await db.exec(SUPABASE_STUB)
  await db.exec(TEAM_SCHEMA_SQL)
  await db.exec(TEAM_SCHEMA_SQL) // running it again must be harmless
  for (const [name, id] of Object.entries(U)) await db.query('insert into auth.users values ($1, $2, $3)', [id, `${name}@x.com`, name === 'unconfirmed' ? null : new Date()])
  await db.exec(firstOwnerSql('owner@x.com'))
  await as(U.owner, `insert into team_members (user_id, role) values ('${U.staff}', 'staff')`)
  await as(U.staff, `insert into clients (name, email) values ('Alice', 'ALICE@x.com'), ('Bob', 'bob@x.com'), ('Not Confirmed', 'unconfirmed@x.com')`)
  await as(U.alice, 'select claim_client()')
  await as(U.bob, 'select claim_client()')
  await db.exec(`insert into deals (client_id, title) select id, 'Roof job' from clients where name = 'Alice'`)
  await as(U.staff, `insert into client_notes (client_id, body, shared_with_client) select id, 'shared with ' || name, true from clients`)
  await as(U.staff, `insert into client_notes (client_id, body) select id, 'private about ' || name from clients`)
}, 60_000)

describe('staff', () => {
  it('see every client, deal and note', async () => {
    expect(await as(U.staff, 'select * from clients')).toHaveLength(3)
    expect(await as(U.staff, 'select * from deals')).toHaveLength(1)
    expect(await as(U.staff, 'select * from client_notes')).toHaveLength(6)
  })
  it('cannot make themselves owner, add team members or delete clients', async () => {
    await refused(U.staff, `insert into team_members (user_id, role) values ('${U.stranger}', 'staff')`)
    expect(await as(U.staff, `update team_members set role = 'owner' where user_id = '${U.staff}' returning *`)).toHaveLength(0)
    expect(await as(U.staff, `delete from clients returning *`)).toHaveLength(0)
  })
})

describe('a client', () => {
  it('sees only their own record and only what was shared with them', async () => {
    expect((await as(U.alice, 'select name from clients')).map(r => r.name)).toEqual(['Alice'])
    expect((await as(U.alice, 'select body from client_notes')).map(r => r.body)).toEqual(['shared with Alice'])
  })
  it('never sees deals or the team', async () => {
    expect(await as(U.alice, 'select * from deals')).toHaveLength(0)
    expect(await as(U.alice, 'select * from team_members')).toHaveLength(0)
  })
  it('can send a request for themselves, not for someone else or already closed', async () => {
    await as(U.alice, `insert into client_requests (client_id, body) values (my_client_id(), 'Please call me')`)
    const bob = (await db.query<{ id: string }>(`select id from clients where name = 'Bob'`)).rows[0].id
    await refused(U.alice, `insert into client_requests (client_id, body) values ('${bob}', 'x')`)
    await refused(U.alice, `insert into client_requests (client_id, body, status) values (my_client_id(), 'x', 'done')`)
    expect(await as(U.bob, 'select * from client_requests')).toHaveLength(0)
    expect(await as(U.staff, 'select * from client_requests')).toHaveLength(1)
  })
  it('cannot change records or join the team', async () => {
    expect(await as(U.alice, `update clients set name = 'Eve' returning *`)).toHaveLength(0)
    await refused(U.alice, `insert into team_members (user_id, role) values ('${U.alice}', 'owner')`)
    await refused(U.alice, `insert into clients (name) values ('x')`)
  })
})

describe('adding staff', () => {
  it('only an owner can, and only for a confirmed account', async () => {
    await refused(U.staff, `select add_staff('stranger@x.com')`)
    await refused(U.alice, `select add_staff('alice@x.com')`)
    expect((await as(U.owner, `select add_staff('unconfirmed@x.com') as ok`))[0].ok).toBe(false)
    expect((await as(U.owner, `select add_staff('nobody@x.com') as ok`))[0].ok).toBe(false)
  })
})

describe('everyone else', () => {
  it('a signed-in stranger sees nothing', async () => {
    for (const t of ['clients', 'deals', 'client_notes', 'client_requests', 'team_members']) expect(await as(U.stranger, `select * from ${t}`), t).toHaveLength(0)
    expect((await as(U.stranger, 'select claim_client() as id'))[0].id).toBeNull()
  })
  it('a visitor who is not signed in is refused outright', async () => {
    await refused(null, 'select * from clients')
    await refused(null, 'select claim_client()')
  })
  it('an unconfirmed email cannot claim a client record', async () => {
    expect((await as(U.unconfirmed, 'select claim_client() as id'))[0].id).toBeNull()
  })
  it('changing a client\'s email takes the old person\'s access away', async () => {
    await as(U.staff, `update clients set email = 'new-bob@x.com' where name = 'Bob'`)
    expect(await as(U.bob, 'select * from clients')).toHaveLength(0)
  })
})
