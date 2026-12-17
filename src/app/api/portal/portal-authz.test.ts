import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { FakeDb } from '@/test-utils/fake-db'
import { hashPasscode, unlockToken, unlockCookieName } from '@/lib/agency/passcode'

// The public client page. Strangers use it by design, so what matters is: a locked page stays locked, answers only touch THIS client's
// records, a quote is answered once, a hidden deliverable cannot be reviewed, and guessing is throttled.

const world = vi.hoisted(() => ({ db: null as unknown as { from: (t: string) => unknown }, allowHits: true }))
vi.mock('@/lib/supabase/server', () => {
  const client = () => ({ from: (t: string) => world.db.from(t), auth: { getUser: async () => ({ data: { user: null } }) } })
  return { createClient: async () => client(), createAdminClient: async () => client(), createServiceClient: () => client() }
})
vi.mock('@/lib/agency/limits', async () => {
  const real = await vi.importActual<typeof import('@/lib/agency/limits')>('@/lib/agency/limits')
  return { ...real, hit: async () => world.allowHits }
})
const sent: string[] = []
vi.mock('@/lib/email', () => ({ sendClientEventAlert: async () => { sent.push('event') }, sendClientFeedbackAlert: async () => { sent.push('feedback') } }))

const HASH = hashPasscode('open-sesame')
let db: FakeDb
const params = (slug: string) => ({ params: Promise.resolve({ slug }) })
const post = (body: unknown, slug = 'open-co', cookie?: string) => new NextRequest(`https://x.test/api/portal/${slug}/x`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } })
const unlocked = (slug: string) => `${unlockCookieName(slug)}=${unlockToken(slug, HASH)}`

beforeEach(() => {
  sent.length = 0; world.allowHits = true
  db = new FakeDb({
    clients: [
      { id: 'c-open', owner_id: 'o1', name: 'Open Co', slug: 'open-co', status: 'active', portal_passcode_hash: null, view_count: 0 },
      { id: 'c-locked', owner_id: 'o1', name: 'Locked Co', slug: 'locked-co', status: 'active', portal_passcode_hash: HASH, view_count: 0 },
      { id: 'c-paused', owner_id: 'o1', name: 'Paused', slug: 'paused-co', status: 'paused', portal_passcode_hash: null, view_count: 0 },
    ],
    client_quotes: [
      { id: 'q1', client_id: 'c-open', status: 'sent', number: 'Q-1', title: 'Site' },
      { id: 'q-locked', client_id: 'c-locked', status: 'sent', number: 'Q-2', title: 'Locked job' },
    ],
    client_deliverables: [
      { id: 'd1', client_id: 'c-open', headline: 'Homepage', is_visible: true, projects: { name: 'Shop' } },
      { id: 'd-hidden', client_id: 'c-open', headline: 'Draft', is_visible: false, projects: { name: 'Shop' } },
      { id: 'd-locked', client_id: 'c-locked', headline: 'Private', is_visible: true, projects: { name: 'X' } },
    ],
    client_feedback: [],
    profiles: [{ id: 'o1', email: 'agency@x.test' }],
  })
  world.db = db
})

describe('a locked page', () => {
  it('refuses a quote answer or a review without the unlock', async () => {
    const quote = await import('./[slug]/quote/route'); const review = await import('./[slug]/review/route')
    expect((await quote.POST(post({ action: 'accept', name: 'Eve', quoteId: 'q-locked' }, 'locked-co'), params('locked-co'))).status).toBe(401)
    expect((await review.POST(post({ kind: 'approved', deliverableId: 'd-locked' }, 'locked-co'), params('locked-co'))).status).toBe(401)
    expect(db.writes()).toEqual([])
  })
  it('accepts them with the unlock cookie the right passcode gives', async () => {
    const quote = await import('./[slug]/quote/route')
    const res = await quote.POST(post({ action: 'accept', name: 'Eve Client', quoteId: 'q-locked' }, 'locked-co', unlocked('locked-co')), params('locked-co'))
    expect(res.status).toBe(200)
  })
  it('does not accept another page\'s unlock cookie', async () => {
    const quote = await import('./[slug]/quote/route')
    const res = await quote.POST(post({ action: 'accept', name: 'Eve Client', quoteId: 'q-locked' }, 'locked-co', unlocked('open-co')), params('locked-co'))
    expect(res.status).toBe(401)
  })
  it('refuses a wrong passcode, sets no cookie, and is throttled', async () => {
    const { POST } = await import('./[slug]/unlock/route')
    const bad = await POST(post({ passcode: 'guess' }, 'locked-co'), params('locked-co'))
    expect(bad.status).toBe(401); expect(bad.headers.get('set-cookie')).toBeNull()
    const good = await POST(post({ passcode: 'open-sesame' }, 'locked-co'), params('locked-co'))
    expect(good.status).toBe(200); expect(good.headers.get('set-cookie')).toContain('HttpOnly')
    world.allowHits = false
    expect((await POST(post({ passcode: 'open-sesame' }, 'locked-co'), params('locked-co'))).status).toBe(429)
  })
})

describe('quotes', () => {
  it('can be answered once, and the second answer is refused', async () => {
    const { POST } = await import('./[slug]/quote/route')
    expect((await POST(post({ action: 'accept', name: 'Eve Client', quoteId: 'q1' }), params('open-co'))).status).toBe(200)
    expect((await POST(post({ action: 'decline', quoteId: 'q1' }), params('open-co'))).status).toBe(409)
    expect(db.rows('client_quotes').find(q => q.id === 'q1')?.status).toBe('accepted')
  })
  it('cannot answer another client\'s quote by naming it', async () => {
    const { POST } = await import('./[slug]/quote/route')
    expect((await POST(post({ action: 'accept', name: 'Eve Client', quoteId: 'q-locked' }), params('open-co'))).status).toBe(404)
    expect(db.rows('client_quotes').find(q => q.id === 'q-locked')?.status).toBe('sent')
  })
  it('needs a real name to accept, and a valid action', async () => {
    const { POST } = await import('./[slug]/quote/route')
    expect((await POST(post({ action: 'accept', name: 'E', quoteId: 'q1' }), params('open-co'))).status).toBe(400)
    expect((await POST(post({ action: 'delete', quoteId: 'q1' }), params('open-co'))).status).toBe(400)
  })
})

describe('reviews', () => {
  it('records feedback on a visible deliverable of this client only', async () => {
    const { POST } = await import('./[slug]/review/route')
    expect((await POST(post({ kind: 'approved', deliverableId: 'd1', name: 'Eve' }), params('open-co'))).status).toBe(200)
    expect(db.rows('client_feedback').length).toBe(1)
    expect(db.rows('client_deliverables').find(d => d.id === 'd1')?.review_status).toBe('approved')
  })
  it('cannot review a hidden deliverable, or another client\'s', async () => {
    const { POST } = await import('./[slug]/review/route')
    expect((await POST(post({ kind: 'approved', deliverableId: 'd-hidden' }), params('open-co'))).status).toBe(404)
    expect((await POST(post({ kind: 'approved', deliverableId: 'd-locked' }), params('open-co'))).status).toBe(404)
    expect(db.rows('client_feedback')).toEqual([])
  })
  it('needs a note to ask for changes, and throttles a flood', async () => {
    const { POST } = await import('./[slug]/review/route')
    expect((await POST(post({ kind: 'changes_requested', deliverableId: 'd1' }), params('open-co'))).status).toBe(400)
    world.allowHits = false
    expect((await POST(post({ kind: 'comment', note: 'hi', deliverableId: 'd1' }), params('open-co'))).status).toBe(429)
  })
  it('does not leak a key typed into a note', async () => {
    const { POST } = await import('./[slug]/review/route')
    // Built at run time so this file never contains something that looks like a real key.
    const typedKey = ['sk', 'live', 'abcdefghijklmnopqrstuvwx'].join('_')
    await POST(post({ kind: 'comment', note: `use ${typedKey} for it`, deliverableId: 'd1' }), params('open-co'))
    expect(JSON.stringify(db.rows('client_feedback'))).not.toContain(typedKey)
  })
})

describe('a page that is not active', () => {
  it('looks like no page at all', async () => {
    const quote = await import('./[slug]/quote/route'); const unlock = await import('./[slug]/unlock/route')
    expect((await quote.POST(post({ action: 'decline', quoteId: 'q1' }, 'paused-co'), params('paused-co'))).status).toBe(404)
    expect((await unlock.POST(post({ passcode: 'x' }, 'nope'), params('nope'))).status).toBe(404)
  })
})
