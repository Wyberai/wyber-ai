import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const state: { lookup: { data: unknown[] | null; error: unknown }; page: { data: unknown; error: { message: string } | null }; throws: boolean } = {
  lookup: { data: [], error: null }, page: { data: null, error: null }, throws: false,
}
vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: async () => {
    if (state.throws) throw new Error('secret internal detail: db host 10.0.0.1')
    const query = { select: () => query, in: () => query, eq: () => query, limit: async () => state.lookup }
    return { from: () => query, storage: { from: () => ({ download: async (path: string) => (path.endsWith('index.html') ? state.page : { data: null, error: null }) }) } }
  },
}))
vi.mock('@/lib/pwa/icon', () => ({ getOrCreateIcon: async () => Buffer.from('') }))

import { GET } from './route'

const visit = async () => {
  const res = await GET(new NextRequest('https://shop.example.com/api/serve-custom-domain', { headers: { host: 'shop.example.com' } }))
  return { status: res.status, body: await res.text() }
}

beforeEach(() => { state.lookup = { data: [{ id: 'p1', name: 'Shop' }], error: null }; state.page = { data: null, error: null }; state.throws = false })

describe('visitor messages on a custom domain', () => {
  it('says the page is not available when nothing is published there', async () => {
    state.lookup = { data: [], error: null }
    const r = await visit()
    expect(r.status).toBe(404)
    expect(r.body).toContain("This page isn't available")
  })
  it('says the same when the saved page is gone', async () => {
    state.page = { data: null, error: { message: 'Object not found' } }
    expect((await visit()).status).toBe(404)
  })
  it('asks the visitor to reload when the lookup or the read fails on our side', async () => {
    state.lookup = { data: null, error: { message: 'timeout' } }
    expect((await visit()).status).toBe(503)
    state.lookup = { data: [{ id: 'p1', name: 'Shop' }], error: null }
    state.page = { data: null, error: { message: 'gateway timeout' } }
    const r = await visit()
    expect(r.status).toBe(503)
    expect(r.body).toContain("can't be loaded right now")
  })
  it('never shows our error text to a visitor', async () => {
    state.throws = true
    const r = await visit()
    expect(r.status).toBe(503)
    expect(r.body).not.toContain('secret internal detail')
  })
  it('still serves a published page', async () => {
    state.page = { data: { text: async () => '<html><body>Hello</body></html>' }, error: null }
    const r = await visit()
    expect(r.status).toBe(200)
    expect(r.body).toContain('Hello')
  })
})
