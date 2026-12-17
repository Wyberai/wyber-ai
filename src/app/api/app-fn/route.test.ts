import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/supabase/server', () => ({ createAdminClient: async () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) }) }))
vi.mock('@/lib/secrets-crypto', () => ({ decrypt: (v: string) => v }))

const post = (body: string) => import('./route').then(m => m.POST(new NextRequest('https://x.test/api/app-fn', { method: 'POST', body })))
const original = process.env.NEXT_PUBLIC_APP_FUNCTIONS
beforeEach(() => { delete process.env.NEXT_PUBLIC_APP_FUNCTIONS })
afterEach(() => { if (original === undefined) delete process.env.NEXT_PUBLIC_APP_FUNCTIONS; else process.env.NEXT_PUBLIC_APP_FUNCTIONS = original })

describe('POST /api/app-fn', () => {
  it('does not exist while the switch is off', async () => {
    expect((await post('{}')).status).toBe(404)
  })
  it('refuses a body that is too large, and answers any origin with no cookies', async () => {
    process.env.NEXT_PUBLIC_APP_FUNCTIONS = 'on'
    expect((await post('x'.repeat(9000))).status).toBe(413)
    const r = await post(JSON.stringify({ projectId: '11111111-1111-4111-8111-111111111111', action: 'checkout.status' }))
    expect(r.status).toBe(404) // project not found: says nothing more
    expect(r.headers.get('access-control-allow-origin')).toBe('*')
  })
  it('an unknown action is refused', async () => {
    process.env.NEXT_PUBLIC_APP_FUNCTIONS = 'on'
    expect((await post(JSON.stringify({ projectId: 'x', action: 'transfer.money' }))).status).toBe(400)
  })
})
