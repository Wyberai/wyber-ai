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
  createAdminClient: async () => ({ from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { name: 'Chai Tab', first_prompt: 'A tea stall tab app', files: {} } }) }) }) }) }),
}))

import { POST } from './route'
const post = (body: Record<string, unknown>) => POST(new NextRequest('http://t/api/store-listing/for-project', { method: 'POST', body: JSON.stringify(body) }))

beforeEach(() => { user = { id: 'u1' }; mayEdit = true; reply = JSON.stringify({ apple: { name: 'Chai Tab', subtitle: 'Know who owes you tea', promo: 'Log every cup.', description: 'Log each cup.', keywords: 'chai,tea', whatsNew: 'First release.' }, google: { title: 'Chai Tab', short: 'Know who owes you tea.', full: 'Keep a tab for every regular.', whatsNew: 'First release.' } }) })

describe('/api/store-listing/for-project', () => {
  it('needs a signed-in person who may edit the project', async () => {
    user = null
    expect((await post({ projectId: 'p1' })).status).toBe(401)
    user = { id: 'u1' }; mayEdit = false
    expect((await post({ projectId: 'p1' })).status).toBe(404)
  })
  it('writes a listing for both stores and reports anything over a limit', async () => {
    const body = await (await post({ projectId: 'p1' })).json()
    expect(body.listing.google.title).toBe('Chai Tab')
    expect(body.listing.apple.keywords).toBe('chai,tea')
    expect(body.problems).toEqual([])
  })
  it('still gives a usable listing when the writer answers badly', async () => {
    reply = 'sorry'
    const body = await (await post({ projectId: 'p1' })).json()
    expect(body.listing.apple.name).toBe('Chai Tab')
    expect(body.listing.google.short.length).toBeGreaterThan(5)
    expect(body.problems).toEqual([])
  })
})
