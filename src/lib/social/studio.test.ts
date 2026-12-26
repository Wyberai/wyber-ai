// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { upcoming } from './festivals'
import { MAX_CARDS, cleanCards, cleanProfile, suggestMessage, toCards } from './studio'

let user: { id: string } | null = null
let allowed = false
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
  createAdminClient: async () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) }),
}))
vi.mock('@/lib/project-access', () => ({ canEditProject: async () => allowed }))

const card = (id: string, status: string) => ({ id, status, network: 'x', text: 'hello', at: '' })

describe('Social Studio', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('names the dates coming up for the country, soonest first', () => {
    expect(upcoming('IN', '2027-10-20').map(f => f.name)).toEqual(['Dhanteras', 'Diwali', "Guru Nanak Jayanti and Children's Day"])
    expect(upcoming('AE', '2027-11-20')[0]).toMatchObject({ name: 'UAE National Day', inDays: 12 })
    expect(upcoming('other', '2027-10-20')).toEqual([])
  })

  it('keeps only what it can use, and drops posted cards first when full', () => {
    expect(cleanProfile({ tone: '<UNKNOWN>', city: 'N/A' })).toMatchObject({ tone: '', city: '' })
    expect(cleanProfile({ sells: ' water\n cans ', country: 'ZZ', language: 'Klingon' })).toMatchObject({ sells: 'water cans', country: 'other', language: 'English' })
    expect(cleanCards([card('a', 'x'), card('a', 'approved'), { id: 'b', network: 'myspace', text: 'y' }, card('c', 'posted')]).map(c => [c.id, c.status])).toEqual([['a', 'suggested'], ['c', 'posted']])
    const many = [card('old-posted', 'posted'), ...Array.from({ length: MAX_CARDS }, (_, i) => card(`k${i}`, 'approved'))]
    expect(cleanCards(many).map(c => c.id)).not.toContain('old-posted')
  })

  it('gives the model the real dates and cuts its posts to each limit', () => {
    const message = suggestMessage(cleanProfile({ sells: 'sweets', country: 'IN' }), '2027-10-20', ['Old post'], '')
    expect(message).toContain('Diwali: 2027-10-29, in 9 days')
    expect(message).toContain('Old post')
    const cards = toCards({ posts: [{ network: 'x', text: 'word '.repeat(100), reason: 'why' }, { network: 'nope', text: 'z' }] }, new Date(0))
    expect(cards).toHaveLength(1)
    expect(cards[0].text.length).toBeLessThanOrEqual(280)
  })

  it('is off unless switched on, and only for someone who can edit the project', async () => {
    const post = async () => (await import('../../app/api/social/studio/route')).POST(new NextRequest('https://x.test/a', { method: 'POST', body: '{"projectId":"p","action":"load"}' }))
    expect((await post()).status).toBe(404)
    vi.stubEnv('NEXT_PUBLIC_SOCIAL_STUDIO', 'on')
    expect((await post()).status).toBe(401)
    user = { id: 'u' }
    expect((await post()).status).toBe(404)
    allowed = true
    expect(await (await post()).json()).toMatchObject({ profile: null, cards: [] })
  })
})
