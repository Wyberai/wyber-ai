import { describe, it, expect, vi } from 'vitest'
import { makeFakeDb } from '@/lib/agency/fake-db'
import { claudeWithModel } from './own-key-context'
import { decodeOwnModel, encodeOwnModel, endpointFor, isSafeBaseUrl, listModels, loadOwnModel, looksLikeKeyFor, saveOwnModel } from './own-model'
import { encrypt } from './secrets-crypto'

vi.hoisted(() => { process.env.SECRETS_ENCRYPTION_KEY ||= 'ab'.repeat(32) })

describe('addresses a custom provider may use', () => {
  it.each(['https://api.together.xyz/v1', 'https://my-model.example.com'])('allows %s', u => expect(isSafeBaseUrl(u)).toBe(true))
  it.each(['http://api.example.com', 'https://localhost/v1', 'https://127.0.0.1', 'https://10.0.0.5', 'https://169.254.169.254/latest', 'https://192.168.1.1', 'https://172.20.0.1', 'https://2130706433',
    'https://user:pw@api.example.com', 'https://api.example.com:8443', 'https://service.internal', 'https://[::1]', 'https://intranet', 'nonsense'])('refuses %s', u => expect(isSafeBaseUrl(u)).toBe(false))
  it('Amazon Bedrock takes only a Bedrock address', () => {
    expect(endpointFor({ provider: 'bedrock', baseUrl: 'https://bedrock-mantle.us-east-1.api.aws/v1/' })).toBe('https://bedrock-mantle.us-east-1.api.aws/v1')
    expect(endpointFor({ provider: 'bedrock', baseUrl: 'https://bedrock-runtime.eu-west-1.amazonaws.com/openai/v1' })).toBe('https://bedrock-runtime.eu-west-1.amazonaws.com/openai/v1')
    for (const u of ['https://example.com/v1', 'https://bedrock-mantle.us-east-1.evil.com/v1', 'http://bedrock-mantle.us-east-1.api.aws/v1', '']) {
      expect(endpointFor({ provider: 'bedrock', baseUrl: u })).toBeNull()
    }
  })
  it('built-in providers have fixed addresses; custom uses a checked one', () => {
    expect(endpointFor({ provider: 'openai' })).toBe('https://api.openai.com/v1')
    expect(endpointFor({ provider: 'anthropic' })).toBeNull()
    expect(endpointFor({ provider: 'custom', baseUrl: 'https://x.example.com/v1/' })).toBe('https://x.example.com/v1')
    expect(endpointFor({ provider: 'custom', baseUrl: 'http://x.example.com' })).toBeNull()
  })
})

describe('saving and reading a choice', () => {
  it('round trips encrypted, and an older plain Claude key still reads', async () => {
    const stored = encodeOwnModel({ provider: 'openai', key: 'sk-' + 'a'.repeat(30), model: 'gpt-x' })
    expect(stored).not.toContain('gpt-x')
    expect(decodeOwnModel(stored)).toEqual({ provider: 'openai', key: 'sk-' + 'a'.repeat(30), model: 'gpt-x', baseUrl: undefined })
    expect(decodeOwnModel(encrypt('sk-ant-api03-' + 'b'.repeat(40)))).toEqual({ provider: 'anthropic', key: 'sk-ant-api03-' + 'b'.repeat(40), model: '' })
    expect(decodeOwnModel('garbage')).toBeNull()
  })
  it('only returns the person’s own, and nothing while switched off', async () => {
    const saved: Record<string, unknown>[] = []
    const stub = { from: () => ({ upsert: async (row: Record<string, unknown>) => { saved.push(row); return { error: null } } }) }
    expect(await saveOwnModel(stub, 'u', { provider: 'google', key: 'AIza' + 'c'.repeat(30), model: 'gemini-x' })).toBe(true)
    expect(saved[0]).toMatchObject({ user_id: 'u', hint: '…cccc' })
    const db = makeFakeDb({ user_ai_keys: [{ user_id: 'u', anthropic_key_encrypted: saved[0].anthropic_key_encrypted }] })
    expect(await loadOwnModel(db, 'u', true)).toMatchObject({ provider: 'google', model: 'gemini-x' })
    expect(await loadOwnModel(db, 'other', true)).toBeNull()
    expect(await loadOwnModel(db, 'u', false)).toBeNull()
  })
  it('key shapes', () => {
    expect(looksLikeKeyFor('anthropic', 'sk-proj-abc')).toBe(false)
    expect(looksLikeKeyFor('openai', 'sk-proj-' + 'a'.repeat(30))).toBe(true)
    expect(looksLikeKeyFor('openai', 'has space ' + 'a'.repeat(30))).toBe(false)
  })
})

describe('asking a provider for its models', () => {
  const ok = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch
  it('lists and sorts the ids, dropping the models/ prefix', async () => {
    expect(await listModels({ provider: 'google', key: 'k'.repeat(20) }, ok({ data: [{ id: 'models/b' }, { id: 'models/a' }, { id: 'models/a' }] }))).toEqual({ status: 'yes', models: ['a', 'b'] })
  })
  it('401 means the key is wrong; other trouble is "unknown"', async () => {
    expect((await listModels({ provider: 'openai', key: 'k'.repeat(20) }, ok({}, 401))).status).toBe('no')
    expect((await listModels({ provider: 'openai', key: 'k'.repeat(20) }, ok({}, 500))).status).toBe('unknown')
    // Google answers a wrong key with 400, which is still "the key is wrong".
    expect((await listModels({ provider: 'google', key: 'k'.repeat(20) }, ok({}, 400))).status).toBe('no')
    expect((await listModels({ provider: 'custom', key: 'k'.repeat(20), baseUrl: 'http://bad' }, ok({}))).status).toBe('unknown')
  })
})

describe('Claude with a chosen model', () => {
  const seen: Array<{ fn: string; model?: string }> = []
  const base = { messages: { create: (p: { model?: string }) => seen.push({ fn: 'create', model: p.model }), stream: (p: { model?: string }) => seen.push({ fn: 'stream', model: p.model }) } } as never
  it('replaces the model on build calls but leaves the small helper model alone', () => {
    const c = claudeWithModel(base, 'claude-opus-5-5') as unknown as { messages: { create: (p: object) => void; stream: (p: object) => void } }
    c.messages.stream({ model: 'claude-sonnet-5-5' }); c.messages.create({ model: 'claude-haiku-5-5' })
    expect(seen).toEqual([{ fn: 'stream', model: 'claude-opus-5-5' }, { fn: 'create', model: 'claude-haiku-5-5' }])
  })
  it('no chosen model means the client is untouched', () => { expect(claudeWithModel(base, '')).toBe(base) })
})
