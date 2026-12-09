import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

const sent: { to: string; subject: string }[] = []
let optOut = false
vi.mock('@/lib/email/transport', () => ({ sendEmail: async (m: { to: string; subject: string }) => { sent.push({ to: m.to, subject: m.subject }); return { id: 'x' } } }))
vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: async () => ({
    from: (t: string) => {
      const q: Record<string, unknown> = {}
      for (const k of ['select', 'in', 'gte', 'limit']) q[k] = () => q
      const rows = t === 'app_orders' ? [{ project_id: 'p1', item_name: 'Tee', quantity: 1, amount: 49900, currency: 'INR', status: 'paid' }]
        : t === 'projects' ? [{ id: 'p1', name: 'Tee shop', user_id: 'u1' }]
        : [{ id: 'u1', email: 'owner@example.com', email_opt_out: optOut }]
      q.then = (res: (v: unknown) => unknown) => res({ data: rows })
      return q
    },
  }),
}))

const get = (headers: Record<string, string>, qs = '') => import('./route').then(m => m.GET(new NextRequest('https://x.test/api/cron/app-sales-digest' + qs, { headers })))
const env = { ...process.env }
beforeEach(() => { sent.length = 0; optOut = false; process.env.CRON_SECRET = 's3cret'; process.env.NEXT_PUBLIC_APP_FUNCTIONS = 'on' })
afterEach(() => { process.env = { ...env } })

describe('GET /api/cron/app-sales-digest', () => {
  it('refuses without the secret, and when no secret is configured', async () => {
    expect((await get({})).status).toBe(401)
    expect((await get({ authorization: 'Bearer wrong' })).status).toBe(401)
    delete process.env.CRON_SECRET
    expect((await get({ authorization: 'Bearer undefined' })).status).toBe(401)
  })
  it('does nothing while payments are switched off', async () => {
    delete process.env.NEXT_PUBLIC_APP_FUNCTIONS
    expect((await (await get({ authorization: 'Bearer s3cret' })).json()).skipped).toMatch(/not switched on/)
    expect(sent).toEqual([])
  })
  it('sends one email to the owner, and nothing on a dry run or when they opted out', async () => {
    const dry = await (await get({ authorization: 'Bearer s3cret' }, '?dry=1')).json()
    expect(dry).toMatchObject({ dry: true, owners: 1, sent: 1 })
    expect(sent).toEqual([])
    optOut = true
    expect((await (await get({ authorization: 'Bearer s3cret' })).json()).sent).toBe(0)
    optOut = false
    expect((await (await get({ authorization: 'Bearer s3cret' })).json()).sent).toBe(1)
    expect(sent).toEqual([{ to: 'owner@example.com', subject: 'Your week in sales: 1 sale' }])
  })
})
