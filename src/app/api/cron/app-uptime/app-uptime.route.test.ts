import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// A very small stand-in for the database: canned rows per table, and a record of every insert and update.
const state = { projects: [] as unknown[], downs: [] as unknown[], inserts: [] as { table: string; row: Record<string, unknown> }[], updates: [] as { table: string; id: unknown; patch: Record<string, unknown> }[] }
function from(table: string) {
  let op = 'select'; let patch: Record<string, unknown> = {}; let row: Record<string, unknown> = {}
  let idEq: unknown
  const q: Record<string, unknown> = {}
  const chain = () => q
  for (const m of ['select', 'eq', 'neq', 'not', 'gte', 'filter', 'order', 'limit']) q[m] = (...a: unknown[]) => { if (m === 'eq' && a[0] === 'id') idEq = a[1]; return chain() }
  q.insert = (r: Record<string, unknown>) => { op = 'insert'; row = r; state.inserts.push({ table, row: r }); return chain() }
  q.update = (p: Record<string, unknown>) => { op = 'update'; patch = p; return chain() }
  q.single = async () => (op === 'insert' ? { data: { id: 'new' }, error: null } : { data: { email: 'owner@example.com', email_opt_out: false }, error: null })
  q.then = (res: (v: unknown) => unknown) => {
    if (op === 'update') state.updates.push({ table, id: idEq, patch })
    const data = op !== 'select' ? null : table === 'projects' ? state.projects : table === 'notifications' ? state.downs : []
    return Promise.resolve({ data, error: null }).then(res)
  }
  return q
}
vi.mock('@/lib/supabase/server', () => ({ createAdminClient: async () => ({ from }) }))
vi.mock('@/lib/push', () => ({ notifyPush: vi.fn(async () => {}) }))
const sendEmail = vi.fn(async () => {})
vi.mock('@/lib/email', () => ({ sendLiveAppErrorEmail: (...a: unknown[]) => sendEmail(...(a as [])) }))
vi.mock('@/lib/email/unsubscribe', () => ({ unsubscribeUrl: () => 'https://x/unsub' }))
const statuses: Record<string, number | null> = {}
vi.mock('@/lib/ops/app-uptime', async (orig) => ({ ...(await orig<typeof import('@/lib/ops/app-uptime')>()), checkApp: async (url: string) => (url in statuses ? statuses[url] : 200) }))

import { GET } from './route'

const req = (q = '') => new NextRequest('https://wyberai.com/api/cron/app-uptime' + q, { headers: { authorization: 'Bearer s3cret' } })
const project = (over: Record<string, unknown> = {}) => ({ id: 'p1', name: 'McBurgers', user_id: 'u1', subdomain: 'mcb', project_type: 'website', custom_domain: null, custom_domain_verified: null, ...over })

beforeEach(() => {
  state.projects = []; state.downs = []; state.inserts = []; state.updates = []
  for (const k of Object.keys(statuses)) delete statuses[k]
  sendEmail.mockClear()
  process.env.CRON_SECRET = 's3cret'; delete process.env.APP_UPTIME
})

describe('app uptime cron', () => {
  it('refuses a caller without the secret', async () => {
    const r = await GET(new NextRequest('https://wyberai.com/api/cron/app-uptime'))
    expect(r.status).toBe(401)
  })
  it('does nothing while it is switched off, but a dry run still reports', async () => {
    state.projects = [project()]; statuses['https://wyberai.com/app/mcb'] = 500
    expect((await (await GET(req())).json()).skipped).toBe(true)
    const dry = await (await GET(req('?dry=1'))).json()
    expect(dry.down).toBe(1)
    expect(state.inserts).toHaveLength(0)
    expect(sendEmail).not.toHaveBeenCalled()
  })
  it('raises one alert and one email when an app is down, naming the address', async () => {
    process.env.APP_UPTIME = 'on'
    state.projects = [project()]; statuses['https://wyberai.com/app/mcb'] = 502
    const out = await (await GET(req())).json()
    expect(out.alerted).toBe(1)
    expect(state.inserts).toHaveLength(1)
    expect(state.inserts[0].row.payload).toMatchObject({ fingerprint: 'app-down', projectId: 'p1' })
    expect(String((state.inserts[0].row.payload as { message: string }).message)).toMatch(/HTTP 502/)
    expect(sendEmail).toHaveBeenCalledTimes(1)
  })
  it('checks a verified own domain too, and names it when that is the one that fails', async () => {
    process.env.APP_UPTIME = 'on'
    state.projects = [project({ custom_domain: 'mcburgers.in', custom_domain_verified: true })]
    statuses['https://mcburgers.in'] = null
    await GET(req())
    expect(String((state.inserts[0].row.payload as { message: string }).message)).toMatch(/mcburgers\.in did not answer/)
  })
  it('does not alert again within a day while the earlier alert is still open', async () => {
    process.env.APP_UPTIME = 'on'
    state.projects = [project()]; statuses['https://wyberai.com/app/mcb'] = 500
    state.downs = [{ id: 'd1', user_id: 'u1', created_at: new Date(Date.now() - 3_600_000).toISOString(), payload: { projectId: 'p1', fingerprint: 'app-down' } }]
    const out = await (await GET(req())).json()
    expect(out.alerted).toBe(0)
    expect(state.inserts).toHaveLength(0)
    expect(sendEmail).not.toHaveBeenCalled()
  })
  it('marks the alert recovered and adds a quiet "back" notice when the app answers again, with no email', async () => {
    process.env.APP_UPTIME = 'on'
    state.projects = [project()]
    state.downs = [{ id: 'd1', user_id: 'u1', created_at: new Date(Date.now() - 3_600_000).toISOString(), payload: { projectId: 'p1', fingerprint: 'app-down' } }]
    const out = await (await GET(req())).json()
    expect(out.recovered).toBe(1)
    expect(state.updates[0]).toMatchObject({ id: 'd1' })
    expect((state.updates[0].patch.payload as { resolvedAt?: string }).resolvedAt).toBeTruthy()
    expect(state.inserts[0].row).toMatchObject({ read: true })
    expect((state.inserts[0].row.payload as { fingerprint: string }).fingerprint).toBe('app-back')
    expect(sendEmail).not.toHaveBeenCalled()
  })
  it('ignores a downtime alert that already recovered, and writes nothing for a healthy app', async () => {
    process.env.APP_UPTIME = 'on'
    state.projects = [project()]
    state.downs = [{ id: 'd1', user_id: 'u1', created_at: new Date().toISOString(), payload: { projectId: 'p1', fingerprint: 'app-down', resolvedAt: new Date().toISOString() } }]
    const out = await (await GET(req())).json()
    expect(out.recovered).toBe(0)
    expect(state.inserts).toHaveLength(0)
    expect(state.updates).toHaveLength(0)
  })
})
