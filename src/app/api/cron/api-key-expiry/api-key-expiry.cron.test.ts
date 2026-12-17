import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const state = { keys: [] as unknown[], told: [] as { userId: string; keyId: string }[], notifs: [] as unknown[] }
function from(table: string) {
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'not', 'gt', 'lt', 'gte', 'filter', 'limit']) q[m] = () => q
  q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: table === 'api_keys' ? state.keys : state.notifs, error: null }).then(res)
  return q
}
vi.mock('@/lib/supabase/server', () => ({ createServiceClient: () => ({ from }) }))
vi.mock('@/lib/push', () => ({ notify: async (_db: unknown, userId: string, _type: string, p: { keyId: string }) => { state.told.push({ userId, keyId: p.keyId }) } }))

import { GET } from './route'

const NOW = Date.now()
const iso = (d: number) => new Date(NOW + d * 86_400_000).toISOString()
const req = (q = '') => new NextRequest('https://wyberai.com/api/cron/api-key-expiry' + q, { headers: { authorization: 'Bearer s3cret' } })
beforeEach(() => { state.keys = []; state.told = []; state.notifs = []; process.env.CRON_SECRET = 's3cret' })

describe('api key expiry cron', () => {
  it('needs the secret', async () => { expect((await GET(new NextRequest('https://wyberai.com/api/cron/api-key-expiry'))).status).toBe(401) })
  it('tells the owner of a used key that expires soon, once', async () => {
    state.keys = [{ id: 'k1', user_id: 'u1', name: 'Cursor', active: true, expires_at: iso(3), last_used_at: iso(-1) }]
    const out = await (await GET(req())).json()
    expect(out.told).toBe(1)
    expect(state.told).toEqual([{ userId: 'u1', keyId: 'k1' }])
  })
  it('does not tell again when a notice for that key is already there', async () => {
    state.keys = [{ id: 'k1', user_id: 'u1', name: 'Cursor', active: true, expires_at: iso(3), last_used_at: iso(-1) }]
    state.notifs = [{ id: 'n1' }]
    expect((await (await GET(req())).json()).told).toBe(0)
    expect(state.told).toEqual([])
  })
  it('ignores unused keys, and a dry run tells nobody', async () => {
    state.keys = [{ id: 'k2', user_id: 'u2', name: 'Idle', active: true, expires_at: iso(2), last_used_at: iso(-60) }, { id: 'k3', user_id: 'u3', name: 'Used', active: true, expires_at: iso(2), last_used_at: iso(-1) }]
    const dry = await (await GET(req('?dry=1'))).json()
    expect(dry.told).toBe(1)
    expect(state.told).toEqual([])
  })
})
