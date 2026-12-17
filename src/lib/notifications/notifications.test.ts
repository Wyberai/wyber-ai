import { describe, expect, it, vi } from 'vitest'
import { FakeDb } from '@/test-utils/fake-db'
import { CATEGORIES, KNOWN_TYPES, describeNotice, isMuted, timeAgo } from './catalog'

const sent: { type: string; payload: Record<string, unknown> | null }[] = []
vi.mock('@/lib/push', () => ({ notify: async (db: FakeDb, userId: string, type: string, payload?: Record<string, unknown> | null) => { sent.push({ type, payload: payload ?? null }); db.rows('notifications').push({ id: `n${db.rows('notifications').length + 1}`, user_id: userId, type, payload: payload ?? null, read: false, created_at: new Date().toISOString() }) } }))
import { announceEnquiry, announceOrder, announceSubscription } from './events'

const PID = '0a1b2c3d-1111-4222-8333-444455556666'

describe('what the bell says', () => {
  it('says what a payment is, with the amount, the item and where to look', () => {
    const n = describeNotice('payment_received', { projectId: PID, projectName: 'Pune Bakery', item: 'Cake box', amount: 125000, currency: 'inr' })!
    expect(n.title).toContain('1,250')
    expect(n.body).toBe('Cake box, on Pune Bakery.')
    expect(n.tone).toBe('good')
    expect(n.href).toBe(`/project/${PID}?open=payments`)
  })
  it('warns when a payment did not match the price, and says it is not counted', () => {
    const n = describeNotice('payment_check', { projectId: PID, projectName: 'Pune Bakery', amount: 1000, currency: 'INR' })!
    expect(n.tone).toBe('warn')
    expect(n.body).toContain('not counted as money in')
  })
  it('counts repeated crashes and enquiries', () => {
    expect(describeNotice('app_error', { projectId: PID, projectName: 'X', message: 'Cannot read x', count: 7 })!.title).toBe('Visitors hit an error 7 times')
    expect(describeNotice('new_enquiry', { projectId: PID, projectName: 'X', count: 3 })!.title).toBe('3 new enquiries')
    expect(describeNotice('new_enquiry', { projectId: PID, projectName: 'X', count: 1 })!.title).toBe('New enquiry')
  })
  it('knows every kind that is already being sent, so the bell shows them all', () => {
    for (const t of ['app_error', 'build_complete', 'published', 'preview_comment', 'credits_low', 'referral', 'weekly_digest', 'scheduled_agent_skipped', 'scheduled_agent_ran', 'payment_received', 'payment_check', 'subscription_cancelled', 'subscription_past_due', 'new_enquiry']) {
      expect(KNOWN_TYPES.has(t), t).toBe(true)
      expect(describeNotice(t, { projectId: PID, projectName: 'X', url: 'https://x.example.com' }), t).not.toBeNull()
    }
    expect(describeNotice('something_new')).toBeNull()
  })
  it('never leads anywhere unsafe, and never puts a customer in a notice', () => {
    expect(describeNotice('published', { url: 'javascript:alert(1)', projectId: 'not-an-id' })!.href).toBeNull()
    expect(describeNotice('published', { url: '//evil.example.com' })!.href).toBeNull()
    expect(describeNotice('payment_received', { projectId: 'x/../../admin', amount: 1, currency: 'INR' })!.href).toBeNull()
    const text = JSON.stringify(describeNotice('payment_received', { projectId: PID, email: 'buyer@example.com', name: 'A Buyer', amount: 100, currency: 'INR' }))
    expect(text).not.toContain('buyer@')
    expect(text).not.toContain('A Buyer')
  })
  it('lists each kind under exactly one heading, for the choices screen', () => {
    const all = CATEGORIES.flatMap(c => c.types)
    expect(new Set(all).size).toBe(all.length)
    expect(isMuted({ payment_received: false }, 'payment_received')).toBe(true)
    expect(isMuted({}, 'payment_received')).toBe(false)
    expect(isMuted(null, 'anything')).toBe(false)
  })
  it('says how long ago', () => {
    const now = Date.parse('2026-12-10T12:00:00Z')
    expect(timeAgo(new Date(now - 20_000), now)).toBe('just now')
    expect(timeAgo(new Date(now - 5 * 60_000), now)).toBe('5m ago')
    expect(timeAgo(new Date(now - 3 * 3_600_000), now)).toBe('3h ago')
    expect(timeAgo(new Date(now - 2 * 86_400_000), now)).toBe('2d ago')
  })
})

describe('ringing the bell', () => {
  const db = () => { sent.length = 0; return new FakeDb({
    app_orders: [{ id: 'o1', project_id: PID, item_name: 'Cake box', quantity: 1, amount: 125000, currency: 'INR' }],
    app_subscriptions: [{ id: 's1', project_id: PID, item_name: 'Monthly plan' }],
    projects: [{ id: PID, user_id: 'owner1', name: 'Pune Bakery' }],
    notifications: [],
  }) }
  it('tells the owner when an order is paid, and when one needs checking, but not when a checkout is abandoned', async () => {
    const d = db()
    await announceOrder(d as never, 'o1', 'paid')
    await announceOrder(d as never, 'o1', 'mismatch')
    await announceOrder(d as never, 'o1', 'failed')
    expect(sent.map(s => s.type)).toEqual(['payment_received', 'payment_check'])
    expect(sent[0].payload).toMatchObject({ projectId: PID, projectName: 'Pune Bakery', item: 'Cake box', amount: 125000, currency: 'INR' })
    expect(JSON.stringify(sent)).not.toContain('@')
  })
  it('tells the owner of a cancelled or overdue subscription', async () => {
    const d = db()
    await announceSubscription(d as never, 's1', 'cancelled')
    await announceSubscription(d as never, 's1', 'past_due')
    expect(sent.map(s => s.type)).toEqual(['subscription_cancelled', 'subscription_past_due'])
  })
  it('folds a burst of enquiries into one notice that counts them, and keeps projects apart', async () => {
    const d = db()
    await announceEnquiry(d as never, 'owner1', PID, 'Pune Bakery')
    await announceEnquiry(d as never, 'owner1', PID, 'Pune Bakery')
    await announceEnquiry(d as never, 'owner1', PID, 'Pune Bakery')
    await announceEnquiry(d as never, 'owner1', 'another-project', 'Other')
    expect(d.rows('notifications')).toHaveLength(2)
    expect((d.rows('notifications')[0].payload as { count: number }).count).toBe(3)
  })
  it('never throws, whatever the database does', async () => {
    const broken = { from: () => { throw new Error('down') } }
    await expect(announceOrder(broken as never, 'o1', 'paid')).resolves.toBeUndefined()
    await expect(announceEnquiry(broken as never, 'o', 'p', null)).resolves.toBeUndefined()
    await expect(announceSubscription(broken as never, 's', 'cancelled')).resolves.toBeUndefined()
  })
})

import { foldRepeats, unreadCount, type Listed } from './catalog'
describe('the number on the bell', () => {
  const NOW = Date.parse('2026-12-10T12:00:00Z')
  const n = (id: string, ageDays: number, patch: Partial<Listed> = {}): Listed => ({ id, type: 'build_complete', payload: { projectId: PID }, read: false, created_at: new Date(NOW - ageDays * 86_400_000).toISOString(), ...patch })
  it('counts unread notices from the last week, and nothing older or already read', () => {
    expect(unreadCount([n('a', 0.1), n('b', 2), n('c', 9), n('d', 30), n('e', 0.5, { read: true })], NOW)).toBe(2)
    expect(unreadCount([], NOW)).toBe(0)
  })
  it('folds the same notice repeated on the same day into one row, with every id', () => {
    const rows = foldRepeats([n('a', 0.1), n('b', 0.1), n('c', 0.1), n('d', 0.1, { type: 'published', payload: { url: 'https://x.example.com' } }), n('e', 0.1, { payload: { projectId: 'other' } })])
    expect(rows.map(r => [r.item.type, r.count])).toEqual([['build_complete', 3], ['published', 1], ['build_complete', 1]])
    expect(rows[0].ids).toEqual(['a', 'b', 'c'])
  })
  it('keeps notices on different days apart, and never hides how often a crash or an enquiry happened', () => {
    expect(foldRepeats([n('a', 0.1), n('b', 3)]).map(r => r.count)).toEqual([1, 1])
    expect(foldRepeats([n('a', 0.1, { type: 'app_error' }), n('b', 0.1, { type: 'app_error' })]).map(r => r.count)).toEqual([1, 1])
  })
})

describe('app downtime and recovery notices', () => {
  it('says the app is not answering, not that visitors hit an error', () => {
    const n = describeNotice('app_error', { projectId: 'p', projectName: 'McBurgers', fingerprint: 'app-down', message: 'mcburgers.in did not answer when WyberAi checked it.' });
    expect(n?.title).toBe('Your live app is not answering');
    expect(n?.tone).toBe('bad');
    expect(n?.body).toContain('mcburgers.in did not answer');
  });
  it('says when it is back, and ordinary script errors keep their wording', () => {
    expect(describeNotice('app_error', { projectId: 'p', fingerprint: 'app-back' })?.title).toBe('Your live app is answering again');
    expect(describeNotice('app_error', { projectId: 'p', message: 'x is not defined', count: 3 })?.title).toBe('Visitors hit an error 3 times');
  });
});

describe('api key expiry notice', () => {
  it('says which key and when, and leads to settings', () => {
    const n = describeNotice('api_key_expiring', { keyName: 'Cursor', days: 1 })
    expect(n?.title).toBe('An API key is about to stop working')
    expect(n?.body).toContain('Cursor expires tomorrow')
    expect(n?.href).toBe('/settings')
    expect(describeNotice('api_key_expiring', { keyName: 'K', days: 0 })?.body).toContain('expires today')
    expect(describeNotice('api_key_expiring', { keyName: 'K', days: 5 })?.body).toContain('in 5 days')
  })
})
