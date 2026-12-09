import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const ran: string[] = []
vi.mock('@/lib/platform-ref', () => ({ platformRef: () => 'platformref' }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) } }) }))
vi.mock('@/lib/rls-scan-project', () => ({ getAnonConnector: async () => ({ ref: 'theirref' }), getMgmtToken: async () => 'tok' }))
vi.mock('@/lib/supabase-management', () => ({ runSql: async (_t: string, _r: string, sql: string) => { ran.push(sql) } }))

const call = (sql: string) => import('./route').then(m => m.POST(new NextRequest('https://x.test/api/connectors/supabase/apply-schema', { method: 'POST', body: JSON.stringify({ projectId: 'p', sql }) })))

beforeEach(() => { ran.length = 0 })

describe('apply-schema keeps customer data safe', () => {
  it('runs the ordinary SQL a build writes', async () => {
    const j = await (await call('create table if not exists a (id int); alter table a enable row level security;')).json()
    expect(j.applied).toBe(true)
    expect(ran).toHaveLength(1)
  })
  it('holds back a drop table, runs nothing, and says why', async () => {
    const j = await (await call('create table if not exists a (id int); drop table orders;')).json()
    expect(j.applied).toBe(false)
    expect(j.reason).toBe('needs-confirmation')
    expect(j.risks[0].reason).toContain('"orders"')
    expect(ran).toEqual([])
  })
})
