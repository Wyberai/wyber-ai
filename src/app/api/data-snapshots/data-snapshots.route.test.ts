import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { PGlite } from '@electric-sql/pglite'
import type { StorageLike } from '@/lib/data-snapshot/store'

let db: PGlite
const files = new Map<string, Buffer>()
const storage: StorageLike = {
  createBucket: async () => ({}),
  from: () => ({
    upload: async (p, b) => { files.set(p, b); return { error: null } },
    download: async p => (files.has(p) ? { data: new Blob([new Uint8Array(files.get(p)!)]), error: null } : { data: null, error: { message: 'missing' } }),
    list: async prefix => ({ data: [...files.keys()].filter(k => k.startsWith(prefix + '/')).map(k => ({ name: k.slice(prefix.length + 1) })), error: null }),
    remove: async ps => { for (const p of ps) files.delete(p); return { error: null } },
  }),
}
const auth = { user: { id: 'u1' } as { id: string } | null, role: 'owner' as string | null, connected: true }
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: auth.user } }) } }),
  createServiceClient: () => ({ storage }),
}))
vi.mock('@/lib/project-access', () => ({ projectRole: async () => ({ exists: true, role: auth.role }) }))
vi.mock('@/lib/mcp/project-db', () => ({ getProjectSupabase: async () => (auth.connected ? { token: 't', ref: 'abcd' } : null) }))
vi.mock('@/lib/supabase-management', async orig => ({
  ...(await orig<typeof import('@/lib/supabase-management')>()),
  runSql: async (_t: string, _r: string, sql: string) => (await db.query(sql)).rows,
  getPitrEnabled: async () => false,
}))

import { GET, POST } from './route'

const P = '8bc291da-bf81-4180-9f98-849d5590f580'
const post = (b: Record<string, unknown>) => POST(new NextRequest('https://wyberai.com/api/data-snapshots', { method: 'POST', body: JSON.stringify({ projectId: P, ...b }) }))
const get = () => GET(new NextRequest(`https://wyberai.com/api/data-snapshots?projectId=${P}`))
const names = async () => ((await db.query('select name from shop order by id')).rows as { name: string }[]).map(r => r.name)

beforeEach(async () => {
  files.clear(); auth.user = { id: 'u1' }; auth.role = 'owner'; auth.connected = true
  db = new PGlite()
  await db.exec(`create table shop (id serial primary key, name text); insert into shop (name) values ('a'), ('b'), ('c');`)
})
afterEach(async () => { await db.close() })

describe('/api/data-snapshots', () => {
  it('needs a signed-in owner', async () => {
    auth.user = null
    expect((await get()).status).toBe(401)
    auth.user = { id: 'u1' }; auth.role = 'collab-editor'
    expect((await get()).status).toBe(403)
    expect((await post({ action: 'create' })).status).toBe(403)
  })

  it('says so when no database is connected, and still lists nothing', async () => {
    auth.connected = false
    const r = await (await get()).json()
    expect(r).toMatchObject({ ok: true, connected: false, snapshots: [] })
    expect((await post({ action: 'create' })).status).toBe(400)
  })

  it('takes a snapshot, lists it, and reports whether point-in-time recovery is on', async () => {
    const c = await (await post({ action: 'create', label: 'before the sale' })).json()
    expect(c).toMatchObject({ ok: true, snapshot: { label: 'before the sale', tables: 1, rows: 3 } })
    const l = await (await get()).json()
    expect(l.connected).toBe(true)
    expect(l.pitr).toBe(false)
    expect(l.snapshots).toHaveLength(1)
  })

  it('previews a restore, then restores only when confirmed, and keeps a way back', async () => {
    const { snapshot } = await (await post({ action: 'create' })).json()
    await db.exec(`delete from shop where name = 'b'; insert into shop (name) values ('d')`)
    const plan = await (await post({ action: 'plan', snapshotId: snapshot.id })).json()
    expect(plan.plan.lines[0]).toMatchObject({ table: 'shop', now: 3, inSnapshot: 3, action: 'replace' })
    expect(await names()).toEqual(['a', 'c', 'd'])

    const noConfirm = await post({ action: 'restore', snapshotId: snapshot.id })
    expect(noConfirm.status).toBe(400)
    expect(await names()).toEqual(['a', 'c', 'd'])

    const done = await (await post({ action: 'restore', snapshotId: snapshot.id, confirm: true })).json()
    expect(done.ok).toBe(true)
    expect(await names()).toEqual(['a', 'b', 'c'])

    // the data as it was just before the restore can be put back too
    const back = await (await post({ action: 'restore', snapshotId: done.safetySnapshotId, confirm: true })).json()
    expect(back.ok).toBe(true)
    expect(await names()).toEqual(['a', 'c', 'd'])
  })

  it('refuses a restore it cannot do safely, without taking a safety snapshot or changing data', async () => {
    const { snapshot } = await (await post({ action: 'create' })).json()
    await db.exec(`create table orders (id serial primary key, shop_id int references shop(id))`)
    const before = files.size
    const r = await post({ action: 'restore', snapshotId: snapshot.id, confirm: true })
    expect(r.status).toBe(400)
    expect((await r.json()).error).toMatch(/"orders" is not part of this snapshot/)
    expect(files.size).toBe(before)
  })

  it('does not read ids it did not make', async () => {
    expect((await post({ action: 'plan', snapshotId: '../../x' })).status).toBe(404)
    expect((await post({ action: 'delete', snapshotId: 'x/y' })).status).toBe(404)
  })

  it('deletes a snapshot', async () => {
    const { snapshot } = await (await post({ action: 'create' })).json()
    expect((await (await post({ action: 'delete', snapshotId: snapshot.id })).json()).ok).toBe(true)
    expect((await (await get()).json()).snapshots).toHaveLength(0)
  })
})

describe('daily switch through the API', () => {
  it('is off by default, can be turned on and off, and only by the owner', async () => {
    expect((await (await get()).json()).daily).toBe(false)
    expect((await (await post({ action: 'daily', enabled: true })).json()).daily).toBe(true)
    expect((await (await get()).json()).daily).toBe(true)
    expect((await (await post({ action: 'daily', enabled: false })).json()).daily).toBe(false)
    expect((await (await get()).json()).daily).toBe(false)
    expect((await post({ action: 'daily' })).status).toBe(400)
    auth.role = 'org-editor'
    expect((await post({ action: 'daily', enabled: true })).status).toBe(403)
  })
})
