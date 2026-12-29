import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const sql: string[] = []
const asked: string[][] = []
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'me' } } }) } }), createServiceClient: () => ({}) }))
vi.mock('@/lib/rls-scan-project', () => ({
  getAnonConnector: async (_: unknown, project: string, user: string) => { asked.push([project, user]); return { ref: 'theirs' } },
  getMgmtToken: async () => 'tok',
}))
vi.mock('@/lib/supabase-management', () => ({ runSql: async (_t: string, _r: string, q: string) => { sql.push(q); return q.includes('pg_class') ? [{ table_name: 'orders' }] : [{ id: 1, note: 'x'.repeat(300) }] } }))

import { GET } from './route'

const get = (qs: string) => GET(new NextRequest(`http://t/api/database/rows?${qs}`))

beforeEach(() => { sql.length = 0; asked.length = 0; vi.stubEnv('NEXT_PUBLIC_DATA_BROWSER', 'on') })
afterEach(() => vi.unstubAllEnvs())

describe('looking at your own rows', () => {
  it('is off unless switched on', async () => {
    vi.stubEnv('NEXT_PUBLIC_DATA_BROWSER', '')
    expect((await get('projectId=p')).status).toBe(404)
    expect(sql).toEqual([])
  })

  it('reads through the caller’s own connection, and only reads', async () => {
    const body = await (await get('projectId=p&table=orders')).json()
    expect(asked).toEqual([['p', 'me']])
    expect(body.rows[0].note).toHaveLength(201)
    expect(sql.every(q => q.startsWith('select '))).toBe(true)
  })

  it('never puts an unknown name into a query', async () => {
    expect((await get(`projectId=p&table=${encodeURIComponent('orders"; drop table orders; --')}`)).status).toBe(404)
    expect(sql).toHaveLength(1)
  })
})

describe('looking at stored files', () => {
  it('lists names only, through the caller’s own connection', async () => {
    const body = await (await get('projectId=p&files=1')).json()
    expect(body.files).toHaveLength(1)
    expect(sql).toHaveLength(1)
    expect(sql[0]).toContain('from storage.objects')
    expect(sql[0].startsWith('select ')).toBe(true)
  })
})

describe('asking your own question', () => {
  const post = async (query: string) => (await import('./route')).POST(new NextRequest('http://t/api/database/rows', { method: 'POST', body: JSON.stringify({ projectId: 'p', query }) }))

  it('runs it read-only through the caller’s own connection', async () => {
    expect((await post('select * from orders')).status).toBe(200)
    expect(asked).toEqual([['p', 'me']])
    expect(sql).toHaveLength(1)
    expect(sql[0].startsWith('set transaction read only;')).toBe(true)
  })

  it('refuses anything that is not a single read, without running it', async () => {
    expect((await post('drop table orders')).status).toBe(400)
    expect((await post('select 1; drop table orders')).status).toBe(400)
    expect(sql).toEqual([])
  })
})
