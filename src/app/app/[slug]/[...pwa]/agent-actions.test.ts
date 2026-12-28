// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

let stored: string | null = null
let isPublic = true
vi.mock('@/lib/supabase/server', () => ({
  createServiceClient: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ single: async () => (isPublic ? { data: { id: 'p1', name: 'Spoke', thumbnail_url: null } } : { data: null }) }) }) }) }),
    storage: { from: () => ({ download: async () => ({ data: stored === null ? null : new Blob([stored]) }) }) },
  }),
}))
import { GET } from './route'

const call = (file: string) => GET(new NextRequest(`http://x/app/spoke/${file}`), { params: Promise.resolve({ slug: 'spoke', pwa: file.split('/') }) })

describe('/app/{slug}/agent-actions.json', () => {
  beforeEach(() => { stored = null; isPublic = true })

  it('serves the stored list to anyone, as JSON, with open access for assistants', async () => {
    stored = '{"schema":"wyber-actions/1"}\n'
    const res = await call('agent-actions.json')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('application/json')
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
    expect(await res.text()).toBe(stored)
  })

  it('answers the well-known address the same way', async () => {
    stored = '{"schema":"wyber-actions/1"}\n'
    expect((await call('.well-known/agent-actions.json')).status).toBe(200)
  })

  it('is 404 when the site was published before this existed, and for a site that is not public', async () => {
    expect((await call('agent-actions.json')).status).toBe(404)
    stored = '{}'
    isPublic = false
    expect((await call('agent-actions.json')).status).toBe(404)
  })

  it('still refuses other paths', async () => {
    expect((await call('secrets.json')).status).toBe(404)
  })
})
