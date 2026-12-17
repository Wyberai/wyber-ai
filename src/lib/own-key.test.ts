import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import { NextRequest } from 'next/server'
import { makeFakeDb, type Tables } from '@/lib/agency/fake-db'
import { anthropicAccepts, loadOwnKey, looksLikeAnthropicKey, ownKeyEnabled } from './own-key'
import { encrypt } from './secrets-crypto'

// The encryption key is read when its module loads, so it is set before any import.
vi.hoisted(() => { process.env.SECRETS_ENCRYPTION_KEY ||= 'ab'.repeat(32) })

let tables: Tables = { user_ai_keys: [] }
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u' } } }) } }),
  createServiceClient: () => makeFakeDb(tables),
}))

const KEY = 'sk-ant-api03-' + 'a'.repeat(40)
const before = process.env.BYO_KEY
beforeEach(() => { delete process.env.BYO_KEY })
afterEach(() => { process.env.BYO_KEY = before; if (before === undefined) delete process.env.BYO_KEY; vi.unstubAllGlobals() })

describe('own Claude key while switched off (the default)', () => {
  it('is off unless set to exactly "on"', () => {
    expect(ownKeyEnabled()).toBe(false)
    process.env.BYO_KEY = 'true'
    expect(ownKeyEnabled()).toBe(false)
  })
  it('every address answers "not found" without contacting anyone', async () => {
    const calls: string[] = []
    vi.stubGlobal('fetch', async (u: string) => { calls.push(u); return new Response('{}') })
    const route = await import('@/app/api/own-key/route')
    const put = new NextRequest('https://x.test/api/own-key', { method: 'PUT', body: JSON.stringify({ key: KEY }) })
    expect([(await route.GET()).status, (await route.PUT(put)).status, (await route.DELETE()).status]).toEqual([404, 404, 404])
    expect(calls).toEqual([])
  })
  it('never hands out a saved key', async () => {
    expect(await loadOwnKey(makeFakeDb({ user_ai_keys: [{ user_id: 'u', anthropic_key_encrypted: 'x' }] }), 'u')).toBeNull()
  })
  it('builds use a saved key only through the switch, with no credits taken and no fallback to ours', () => {
    const route = fs.readFileSync('src/app/api/generate/route.ts', 'utf8')
    // Only when BYO_KEY is on, and only for the signed-in person's own saved key.
    expect(route).toContain('if (ownKeyEnabled()) {')
    expect(route).toContain('runWithOwnKey(own, () => handlePost(req))')
    // No generation credits, no top-up, no free-plan preview limit, and no routing to our own WyberCode infrastructure.
    expect(route).toContain('if (ownKeyInUse()) cost = 0')
    expect(route).toContain('buildId && authedUserId && !ownKeyInUse()')
    expect(route).toContain("stage === 'plan' && !ownKeyInUse()")
    expect(route).toContain('!ownKeyInUse() && shouldAutoRouteToWyberCode(')
    // The parallel website builder uses the same key too.
    expect(fs.readFileSync('src/lib/model-providers/claude-parallel.ts', 'utf8')).toContain('ownKeyAware(')
  })
})

describe('checking a key', () => {
  it('recognises the shape', () => {
    expect(looksLikeAnthropicKey(KEY)).toBe(true)
    for (const bad of ['', 'sk-proj-abc', 'sk-ant-short', `${KEY} x`]) expect(looksLikeAnthropicKey(bad)).toBe(false)
  })
  it.each([[200, 'yes'], [401, 'no'], [403, 'no'], [529, 'unknown']])('Anthropic answering %i means %s', async (status, expected) => {
    expect(await anthropicAccepts(KEY, (async () => new Response('{}', { status })) as typeof fetch)).toBe(expected)
  })
  it('a network failure is "unknown", not a rejection', async () => {
    expect(await anthropicAccepts(KEY, (async () => { throw new Error('offline') }) as typeof fetch)).toBe('unknown')
  })
})

describe('when switched on', () => {
  it('returns only that user’s key, decrypted', async () => {
    process.env.BYO_KEY = 'on'
    const stored = encrypt(KEY)
    expect(stored).not.toContain(KEY)
    tables = { user_ai_keys: [{ user_id: 'u', anthropic_key_encrypted: stored }] }
    expect(await loadOwnKey(makeFakeDb(tables), 'u')).toBe(KEY)
    expect(await loadOwnKey(makeFakeDb(tables), 'other')).toBeNull()
  })
})
