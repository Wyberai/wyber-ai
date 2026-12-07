import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

let user: { id: string } | null
let allowed: boolean
let project: Record<string, unknown> | null
let credits: number
let deducts: number[]
let usage: { reason: string; user_id: string; amount: number }[]
let saves: Record<string, unknown>[]
let rpcFails: boolean

vi.mock('@/lib/project-access', () => ({ mayActOnProject: async () => allowed }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
  createAdminClient: async () => ({
    from: (table: string) => {
      let reason: string | null = null
      let prefix: string | null = null
      const rows = () => usage.filter(u => (reason === null || u.reason === reason) && (prefix === null || u.reason.startsWith(prefix)))
      const q: Record<string, unknown> = {}
      q.select = () => q
      q.eq = (column: string, value: string) => { if (column === 'reason') reason = value; return q }
      q.like = (_c: string, pattern: string) => { prefix = pattern.replace(/%$/, ''); return Promise.resolve({ data: rows() }) }
      q.limit = async () => ({ data: rows() })
      q.single = async () => (table === 'projects' ? { data: project } : { data: { credits } })
      q.insert = async (row: (typeof usage)[number]) => { usage.push(row); return {} }
      q.update = (values: Record<string, unknown>) => ({ eq: async () => { saves.push(values); project = { ...project, ...values }; return { error: null } } })
      return q
    },
    rpc: async (_n: string, args: { p_amount: number }) => {
      if (rpcFails) return { data: null, error: { message: 'x' } }
      deducts.push(args.p_amount); credits -= args.p_amount
      return { data: { new_credits: credits }, error: null }
    },
  }),
}))

const page = "import { HeroCentered } from './wyber-sections'\nexport default function App() {\n  return (\n    <main>\n      <HeroCentered headline=\"Bread\" sub=\"Daily\" />\n    </main>\n  )\n}\n"

beforeEach(() => {
  user = { id: 'u1' }; allowed = true
  project = { name: 'Loaf', project_type: 'website', files: { 'src/App.tsx': { content: page } } }
  credits = 100; deducts = []; usage = []; saves = []; rpcFails = false
})

const post = (body: unknown) => import('./route').then(m => m.POST(new NextRequest('https://x.test/api/projects/blocks', { method: 'POST', body: JSON.stringify(body) })))

describe('applying a component', () => {
  it('needs a signed-in person who may edit the project', async () => {
    user = null
    expect((await post({ projectId: 'p', id: 'Card' })).status).toBe(401)
    user = { id: 'u1' }; allowed = false
    expect((await post({ projectId: 'p', id: 'Card' })).status).toBe(404)
    expect(deducts).toEqual([])
  })
  it('saves the change and charges the price of its kind', async () => {
    const res = await post({ projectId: 'p', id: 'AmbientHero' })
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.cost).toBe(20)
    expect(deducts).toEqual([20])
    expect(data.written['src/App.tsx']).toContain('<AmbientHero')
    expect(usage[0].reason).toBe('component:p:AmbientHero')
    expect(saves).toHaveLength(1)
  })
  it('does not charge twice for the same component in the same project', async () => {
    await post({ projectId: 'p', id: 'Card' })
    expect(deducts).toEqual([5])
    project = { name: 'Loaf', project_type: 'website', files: { 'src/App.tsx': { content: page } } }
    expect((await (await post({ projectId: 'p', id: 'Card' })).json()).cost).toBe(0)
    expect(deducts).toEqual([5])
  })
  it('charges nothing when it cannot be applied', async () => {
    const res = await post({ projectId: 'p', id: 'HeaderBar' })
    expect(res.status).toBe(400)
    expect(deducts).toEqual([])
    expect(saves).toEqual([])
  })
  it('changes nothing without enough credits, or when charging fails', async () => {
    credits = 3
    expect((await post({ projectId: 'p', id: 'Card' })).status).toBe(402)
    expect(saves).toEqual([])
    credits = 100; rpcFails = true
    expect((await post({ projectId: 'p', id: 'Card' })).status).toBe(402)
    expect(JSON.stringify(project!.files)).not.toContain('<Card')
  })
  it('swaps the first screen for a video design, keeping the words', async () => {
    const data = await (await post({ projectId: 'p', id: 'VideoHero', swap: { file: 'src/App.tsx', from: 'HeroCentered' }, video: 'https://cdn.example.com/a.mp4' })).json()
    expect(data.written['src/App.tsx']).toContain('<VideoHero headline="Bread" sub="Daily"')
    expect(data.written['src/App.tsx']).toContain('video="https://cdn.example.com/a.mp4"')
  })
  it('ignores a video address that could break out of the page', async () => {
    const data = await (await post({ projectId: 'p', id: 'VideoHero', video: 'https://x.com/a.mp4" onError={alert(1)} "' })).json()
    expect(data.written['src/App.tsx']).not.toContain('onError')
  })
  it('adds a phone component to a phone app', async () => {
    project = { name: 'Go', project_type: 'mobile', files: { 'App.tsx': { content: "<ScrollView>\n</ScrollView>\n" } } }
    const data = await (await post({ projectId: 'p', id: 'RateUs' })).json()
    expect(data.cost).toBe(10)
    expect(data.written['components/blocks/RateUs.tsx']).toContain('export default function RateUs')
  })
  it('says what the project already paid for', async () => {
    usage = [{ reason: 'component:p:Card', user_id: 'u1', amount: 5 }]
    const { GET } = await import('./route')
    expect(await (await GET(new NextRequest('https://x.test/api/projects/blocks?projectId=p'))).json()).toEqual({ owned: ['Card'] })
  })
})
