import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

let user: { id: string } | null
let project: Record<string, unknown> | null
let credits: number
let deducts: number[]
let usageRows: Record<string, unknown>[]
let rpcFails: boolean

vi.mock('@/lib/ai-usage', () => ({ createAnthropic: () => ({ messages: { create: async () => ({ content: [] }) } }) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
  createAdminClient: async () => ({
    from: (table: string) => {
      const q: Record<string, unknown> = {}
      q.select = () => q
      q.eq = () => q
      q.single = async () => (table === 'projects' ? { data: project } : { data: { credits } })
      q.insert = (row: Record<string, unknown>) => { usageRows.push(row); return Promise.resolve({}) }
      return q
    },
    rpc: async (_n: string, args: { p_amount: number }) => {
      if (rpcFails) return { data: null, error: { message: 'x' } }
      deducts.push(args.p_amount); credits -= args.p_amount
      return { data: { new_credits: credits }, error: null }
    },
  }),
}))

beforeEach(() => {
  user = { id: 'u1' }
  project = { name: 'App', files: { 'src/a.ts': 'export const a = 1' }, published_url: null, is_public: false }
  credits = 500; deducts = []; usageRows = []; rpcFails = false
})

let n = 0
const call = (body: unknown) => import('./route').then(m => m.POST(new NextRequest('https://x.test/api/dev-actions/run', { method: 'POST', headers: { 'x-forwarded-for': `1.1.1.${n++}` }, body: JSON.stringify(body) })))

describe('POST /api/dev-actions/run', () => {
  it('needs a signed-in user', async () => {
    user = null
    expect((await call({ projectId: 'p', actionId: 'secrets-sweep' })).status).toBe(401)
  })
  it('rejects a missing project id, an unknown action and an action that only opens another panel', async () => {
    expect((await call({ actionId: 'secrets-sweep' })).status).toBe(400)
    expect((await call({ projectId: 'p', actionId: 'rm-rf' })).status).toBe(400)
    expect((await call({ projectId: 'p', actionId: 'security-beast' })).status).toBe(400)
    expect(deducts).toEqual([])
  })
  it('does not run for a project that is not the signed-in user\'s', async () => {
    project = null
    expect((await call({ projectId: 'p', actionId: 'secrets-sweep' })).status).toBe(404)
    expect(deducts).toEqual([])
  })
  it('refuses with 402 and charges nothing when the balance is too low', async () => {
    credits = 10
    const res = await call({ projectId: 'p', actionId: 'secrets-sweep' })
    expect(res.status).toBe(402)
    expect(deducts).toEqual([])
  })
  it('runs, then charges the listed price once, and records the use', async () => {
    const res = await call({ projectId: 'p', actionId: 'secrets-sweep' })
    expect(res.status).toBe(200)
    const j = await res.json()
    expect(j.cost).toBe(40)
    expect(j.creditsRemaining).toBe(460)
    expect(deducts).toEqual([40])
    expect(usageRows[0]).toMatchObject({ amount: 40, reason: 'dev-action:secrets-sweep' })
  })
  it('charges nothing when the action cannot run (not published)', async () => {
    const res = await call({ projectId: 'p', actionId: 'attack' })
    expect(res.status).toBe(422)
    expect((await res.json()).error).toMatch(/Publish/)
    expect(deducts).toEqual([])
  })
  it('does not look at an address when the project is not public, even if one is stored', async () => {
    project = { ...project!, published_url: 'https://wyberai.com/app/x', is_public: false }
    expect((await call({ projectId: 'p', actionId: 'attack' })).status).toBe(422)
  })
  it('gives no result if the charge itself fails', async () => {
    rpcFails = true
    const res = await call({ projectId: 'p', actionId: 'secrets-sweep' })
    expect(res.status).toBe(402)
  })
})

describe('shared executor', () => {
  it('release notes with no saved version fails without charging', async () => {
    const { executeAction } = await import('@/lib/dev-actions/execute')
    const db = {
      from: (t: string) => {
        const q: Record<string, unknown> = {}
        q.select = () => q; q.eq = () => q; q.order = () => q; q.limit = async () => ({ data: [] })
        q.single = async () => (t === 'projects' ? { data: project } : { data: { credits } })
        return q
      },
      rpc: async () => { throw new Error('must not charge') },
    }
    const out = await executeAction(db as never, 'u1', 'p', 'release-notes')
    expect(out.ok).toBe(false)
    expect(out.status).toBe(422)
  })
})
