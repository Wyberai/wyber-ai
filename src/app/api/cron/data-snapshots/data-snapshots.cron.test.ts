import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { PGlite } from '@electric-sql/pglite'
import type { StorageLike } from '@/lib/data-snapshot/store'

const files = new Map<string, Buffer>()
const storage: StorageLike & { from(n: string): ReturnType<StorageLike['from']> } = {
  createBucket: async () => ({}),
  from: () => ({
    upload: async (p, b) => { if (files.has(p)) return { error: { message: 'exists' } }; files.set(p, b); return { error: null } },
    download: async p => (files.has(p) ? { data: new Blob([new Uint8Array(files.get(p)!)]), error: null } : { data: null, error: { message: 'missing' } }),
    list: async prefix => {
      const keys = [...files.keys()]
      if (prefix === '') return { data: [...new Set(keys.map(k => k.split('/')[0]))].map(name => ({ name })), error: null }
      return { data: keys.filter(k => k.startsWith(prefix + '/')).map(k => ({ name: k.slice(prefix.length + 1) })), error: null }
    },
    remove: async ps => { for (const p of ps) files.delete(p); return { error: null } },
  }),
}
let db: PGlite
const connected = new Set<string>()
vi.mock('@/lib/supabase/server', () => ({
  createServiceClient: () => ({ storage, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { user_id: 'u1' } }) }) }) }) }),
}))
vi.mock('@/lib/mcp/project-db', () => ({ getProjectSupabase: async (_u: string, pid: string) => (connected.has(pid) ? { token: 't', ref: 'r' } : null) }))
vi.mock('@/lib/supabase-management', async orig => ({ ...(await orig<typeof import('@/lib/supabase-management')>()), runSql: async (_t: string, _r: string, sql: string) => (await db.query(sql)).rows }))

import { GET } from './route'
import { writeSettings } from '@/lib/data-snapshot/auto'
import { listSnapshots } from '@/lib/data-snapshot/store'

const A = '8bc291da-bf81-4180-9f98-849d5590f580', B = '11111111-2222-3333-4444-555555555555', C = '99999999-2222-3333-4444-555555555555'
const req = (q = '') => new NextRequest('https://wyberai.com/api/cron/data-snapshots' + q, { headers: { authorization: 'Bearer s3cret' } })

beforeEach(async () => { files.clear(); connected.clear(); process.env.CRON_SECRET = 's3cret'; db = new PGlite(); await db.exec(`create table t (id int primary key); insert into t values (1)`) })
afterEach(async () => { await db.close() })

describe('daily snapshot cron', () => {
  it('refuses a caller without the secret', async () => {
    expect((await GET(new NextRequest('https://wyberai.com/api/cron/data-snapshots'))).status).toBe(401)
  })
  it('snapshots only the projects that switched it on, and only when due', async () => {
    connected.add(A); connected.add(B)
    await writeSettings(storage, A, { daily: true })
    await writeSettings(storage, B, { daily: false })
    const out = await (await GET(req())).json()
    expect(out.taken).toEqual([A])
    expect((await listSnapshots(storage, A))[0]).toMatchObject({ reason: 'daily', rows: 1 })
    expect(await listSnapshots(storage, B)).toEqual([])
    // already has a fresh one: nothing more today
    expect((await (await GET(req())).json()).taken).toEqual([])
  })
  it('a dry run lists who is due and takes nothing', async () => {
    connected.add(A)
    await writeSettings(storage, A, { daily: true })
    const out = await (await GET(req('?dry=1'))).json()
    expect(out.due).toEqual([A]); expect(out.taken).toEqual([])
    expect(await listSnapshots(storage, A)).toEqual([])
  })
  it('reports a project that is no longer connected instead of failing the whole run', async () => {
    connected.add(A)
    await writeSettings(storage, A, { daily: true }); await writeSettings(storage, C, { daily: true })
    const out = await (await GET(req())).json()
    expect(out.taken).toEqual([A])
    expect(out.failed).toEqual([{ id: C, reason: 'not connected' }])
  })
})
