import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({
  user: { id: 'u1' } as { id: string } | null,
  credits: 10,
  covered: false,
  allowed: true,
  b64: 'aGk=' as string | null,
  url: 'https://img/x.png' as string | null,
  rpc: vi.fn(),
  insert: vi.fn(),
  generate: vi.fn(),
  limit: vi.fn(),
  holiday: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: h.user } }) } }),
  createServiceClient: () => ({
    rpc: h.rpc,
    from: (table: string) => table === 'profiles'
      ? { select: () => ({ eq: () => ({ single: async () => ({ data: { credits: h.credits } }) }) }) }
      : { insert: (row: unknown) => { h.insert(row); return Promise.resolve({}) } },
  }),
}))
vi.mock('@/lib/rate-limit-db', () => ({ rateLimitDb: h.limit }))
vi.mock('@/lib/offers/holiday-server', () => ({ holidayPicturesFree: h.holiday }))
vi.mock('@/lib/generate-image-persist', () => ({
  generateImageB64: h.generate,
  persistImage: async () => h.url,
  imageKey: () => 'u1/x.png',
}))

import { POST } from './route'

const call = (body: unknown = { prompt: 'a cat' }) =>
  POST(new NextRequest('http://localhost/api/generate-image', { method: 'POST', body: JSON.stringify(body) }))

beforeEach(() => {
  vi.stubEnv('OPENAI_API_KEY', 'test-key')
  Object.assign(h, { user: { id: 'u1' }, credits: 10, covered: false, allowed: true, b64: 'aGk=', url: 'https://img/x.png' })
  h.rpc.mockReset().mockResolvedValue({ data: { new_credits: 9 } })
  h.insert.mockReset()
  h.generate.mockReset().mockImplementation(async () => h.b64)
  h.limit.mockReset().mockImplementation(async () => ({ allowed: h.allowed, remaining: 0 }))
  h.holiday.mockReset().mockImplementation(async () => h.covered)
})

describe('POST /api/generate-image', () => {
  it('refuses a signed-out caller', async () => {
    h.user = null
    expect((await call()).status).toBe(401)
    expect(h.generate).not.toHaveBeenCalled()
  })

  it('charges one credit for a picture and records it', async () => {
    const res = await call()
    expect(await res.json()).toEqual({ url: 'https://img/x.png', creditsCharged: 1, credits: 9 })
    expect(h.rpc).toHaveBeenCalledWith('deduct_credits', { p_user_id: 'u1', p_amount: 1 })
    expect(h.insert).toHaveBeenCalledWith({ user_id: 'u1', amount: 1, reason: 'image-generate', credits_before: 10, credits_after: 9 })
  })

  it('limits each person, before doing any work', async () => {
    h.allowed = false
    expect((await call()).status).toBe(429)
    expect(h.limit).toHaveBeenCalledWith('img-gen:u1', 15, 600_000)
    expect(h.generate).not.toHaveBeenCalled()
    expect(h.rpc).not.toHaveBeenCalled()
  })

  it('refuses without credits and makes no picture', async () => {
    h.credits = 0
    expect((await call()).status).toBe(402)
    expect(h.generate).not.toHaveBeenCalled()
  })

  it('is free while the holiday offer covers the project, even with no credits', async () => {
    h.covered = true
    h.credits = 0
    const res = await call({ prompt: 'a cat', projectId: 'p1' })
    expect((await res.json()).creditsCharged).toBe(0)
    expect(h.holiday).toHaveBeenCalledWith(expect.anything(), 'u1', 'p1')
    expect(h.rpc).not.toHaveBeenCalled()
    expect(h.insert).not.toHaveBeenCalled()
  })

  it('charges when no project is named, without asking about the offer', async () => {
    h.covered = true
    expect((await (await call()).json()).creditsCharged).toBe(1)
    expect(h.holiday).not.toHaveBeenCalled()
  })

  it('does not charge when generation or storage fails', async () => {
    h.b64 = null
    expect((await call()).status).toBe(502)
    h.b64 = 'aGk='
    h.url = null
    expect((await call()).status).toBe(500)
    expect(h.rpc).not.toHaveBeenCalled()
  })
})
