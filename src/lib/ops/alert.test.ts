import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const sent: { to: unknown; subject: string; text?: string }[] = []
const counts = new Map<string, number>()
vi.mock('@/lib/email/transport', () => ({ sendEmail: async (m: { to: unknown; subject: string; text?: string }) => { sent.push(m) } }))
vi.mock('@/lib/rate-limit-db', () => ({
  rateLimitDb: async (key: string, max: number) => { const n = (counts.get(key) ?? 0) + 1; counts.set(key, n); return { allowed: n <= max, remaining: Math.max(0, max - n) } },
}))

import { alertFounder, scrub } from './alert'

beforeEach(() => { sent.length = 0; counts.clear(); vi.stubEnv('VERCEL_ENV', 'production') })

describe('alerting the founder', () => {
  it('writes once for a fault, however many times and with whatever numbers it happens', async () => {
    await alertFounder({ source: 'server', message: 'Order 41 could not be saved', path: 'POST /api/x' })
    await alertFounder({ source: 'server', message: 'Order 42 could not be saved', path: 'POST /api/x' })
    expect(sent).toHaveLength(1)
    expect(sent[0].subject).toContain('Order 41 could not be saved')
  })
  it('stops at a daily ceiling, and browser noise cannot use up the server’s share', async () => {
    for (let i = 0; i < 40; i++) await alertFounder({ source: 'browser', message: 'crash ' + 'a'.repeat(i + 1) })
    expect(sent).toHaveLength(6)
    await alertFounder({ source: 'server', message: 'database down' })
    expect(sent).toHaveLength(7)
  })
  it('keeps keys, addresses, ids and query strings out', () => {
    const out = scrub('Bad key sk_live_abcdef123456 for asha@example.com at /reset?token=abc123 id 0f9c2b1e4a7d4c6f9b2e8d1a5c3f7e90')
    expect(out).not.toMatch(/sk_live|asha@|token=|0f9c2b1e/)
  })
  it('stays quiet outside the live site, and never throws', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview')
    expect(await alertFounder({ source: 'server', message: 'x' })).toBe(false)
    expect(sent).toHaveLength(0)
  })
})

describe('/api/client-error', () => {
  const post = async (body: string, ip = '1.1.1.1') => (await import('@/app/api/client-error/route')).POST(new NextRequest('https://x.test/api/client-error', { method: 'POST', body, headers: { 'x-forwarded-for': ip, 'content-type': 'application/json' } }))
  it('answers the same for anything, and one visitor cannot send many', async () => {
    expect((await post('not json')).status).toBe(204)
    for (let i = 0; i < 20; i++) expect((await post(JSON.stringify({ message: 'boom ' + 'b'.repeat(i + 1) }), '2.2.2.2')).status).toBe(204)
    expect(sent.length).toBeLessThanOrEqual(5)
  })
})
