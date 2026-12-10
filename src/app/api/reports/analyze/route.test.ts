import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

let user: { id: string } | null
let mayEdit: boolean
let reply: string
let seenByWriter: string[]

vi.mock('@/lib/ai-allowance', () => ({ overAiAllowance: async () => null }))
vi.mock('@/lib/ai-usage', () => ({ createAnthropic: () => ({}) }))
vi.mock('@/lib/understand/model-call', () => ({ cheapModelCall: () => async (_s: string, u: string) => { seenByWriter.push(u); return { text: reply, inputTokens: 1, outputTokens: 1 } } }))
vi.mock('@/lib/project-access', () => ({ canEditProject: async () => mayEdit }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
  createAdminClient: async () => ({ from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { name: 'Spoke and Chain', first_prompt: 'A bicycle repair shop', files: {} } }) }) }) }) }),
}))

import { POST } from './route'
const post = (body: Record<string, unknown>) => POST(new NextRequest('http://t/api/reports/analyze', { method: 'POST', body: JSON.stringify(body) }))
const GSC = `Top queries,Clicks,Impressions,CTR,Position\nbicycle repair baner,42,900,4.67%,3.2\nputure repair near me,1,300,0.33%,11.4\nzzz private person name,2,40,5%,12\n`

beforeEach(() => { user = { id: 'u1' }; mayEdit = true; seenByWriter = []; reply = JSON.stringify(['Update the page that matches "puncture repair near me" this week: it shows 300 times at position 11.4.', 'Rewrite the title for "bicycle repair baner" so it says what you offer.']) })

describe('/api/reports/analyze', () => {
  it('needs a signed-in person who may edit the project, and a file', async () => {
    user = null
    expect((await post({ projectId: 'p1', text: GSC })).status).toBe(401)
    user = { id: 'u1' }; mayEdit = false
    expect((await post({ projectId: 'p1', text: GSC })).status).toBe(404)
    mayEdit = true
    expect((await post({ projectId: 'p1', text: '  ' })).status).toBe(400)
    expect((await post({ projectId: 'p1', text: 'x'.repeat(1_600_000) })).status).toBe(413)
  })
  it('reads a Search Console file and gives steps, without sending the file to the writer', async () => {
    const body = await (await post({ projectId: 'p1', text: GSC, kind: 'search-console' })).json()
    expect(body.analysis.kind).toBe('search-console')
    expect(body.analysis.findings.length).toBeGreaterThan(0)
    expect(body.steps).toHaveLength(2)
    expect(body.analysis.facts).toBeUndefined()
    expect(seenByWriter).toHaveLength(1)
    expect(seenByWriter[0]).not.toContain('Top queries,Clicks')
  })
  it('gives plain steps when the writer answers badly', async () => {
    reply = 'sorry'
    const body = await (await post({ projectId: 'p1', text: GSC })).json()
    expect(body.steps.length).toBeGreaterThan(0)
  })
  it('says what to do about a file it cannot read, and does not call the writer', async () => {
    const body = await (await post({ projectId: 'p1', text: 'Name,Phone\nA,1\nB,2' })).json()
    expect(body.analysis.kind).toBe('unknown')
    expect(body.steps).toEqual([])
    expect(seenByWriter).toHaveLength(0)
  })
})
