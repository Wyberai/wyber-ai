import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

let user: { id: string } | null
let mayEdit: boolean
let reply: string

vi.mock('@/lib/ai-allowance', () => ({ overAiAllowance: async () => null }))
vi.mock('@/lib/ai-usage', () => ({ createAnthropic: () => ({}) }))
vi.mock('@/lib/understand/model-call', () => ({ cheapModelCall: () => async () => ({ text: reply, inputTokens: 1, outputTokens: 1 }) }))
vi.mock('@/lib/project-access', () => ({ canEditProject: async () => mayEdit }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
  createAdminClient: async () => ({ from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { name: 'Spoke and Chain', first_prompt: 'A bicycle repair shop in Baner', files: {} } }) }) }) }) }),
}))

import { POST } from './route'
const post = (body: Record<string, unknown>) => POST(new NextRequest('http://t/api/social/draft', { method: 'POST', body: JSON.stringify(body) }))

beforeEach(() => { user = { id: 'u1' }; mayEdit = true; reply = JSON.stringify({ x: { text: 'We fix bikes on Sundays too.' }, linkedin: { text: 'Why we write down every repair for the customer.' } }) })

describe('/api/social/draft', () => {
  it('needs a signed-in person who may edit the project', async () => {
    user = null
    expect((await post({ projectId: 'p1', networks: ['x'] })).status).toBe(401)
    user = { id: 'u1' }; mayEdit = false
    expect((await post({ projectId: 'p1', networks: ['x'] })).status).toBe(404)
  })
  it('writes one post per network asked for and reports what is wrong with each', async () => {
    const r = await post({ projectId: 'p1', networks: ['x', 'linkedin', 'instagram'], goal: 'Sunday opening' })
    const body = await r.json()
    expect(Object.keys(body.drafts).sort()).toEqual(['instagram', 'linkedin', 'x'])
    expect(body.drafts.x.text).toBe('We fix bikes on Sundays too.')
    expect(body.drafts.instagram.text.length).toBeGreaterThan(10)
    // No picture yet, so Instagram says so.
    expect(body.problems.instagram).toContain('Instagram needs a picture or video. Add one.')
    expect(body.problems.x).toEqual([])
  })
  it('ignores unknown networks, and asks for at least one', async () => {
    expect((await post({ projectId: 'p1', networks: ['myspace'] })).status).toBe(400)
    expect((await post({ projectId: 'p1' })).status).toBe(400)
  })
  it('plans a week', async () => {
    reply = 'broken'
    const body = await (await post({ projectId: 'p1', action: 'ideas' })).json()
    expect(body.ideas).toHaveLength(7)
  })
})
