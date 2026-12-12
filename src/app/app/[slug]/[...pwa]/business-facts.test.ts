// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { extractFacts } from '@/lib/agent-ready/facts'

const files = new Map<string, string>()
vi.mock('@/lib/supabase/server', () => ({
  createServiceClient: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ single: async () => ({ data: { id: 'p1', name: 'Spoke and Chain', thumbnail_url: null } }) }) }) }) }),
    storage: { from: () => ({ download: async (p: string) => ({ data: files.has(p) ? new Blob([files.get(p)!]) : null }) }) },
  }),
}))
import { GET } from './route'
const call = (file: string) => GET(new NextRequest(`http://x/app/spoke/${file}`), { params: Promise.resolve({ slug: 'spoke', pwa: file.split('/') }) })

const SNAP = '<h1>Spoke and Chain</h1><address>Shop 4, Baner Road, Pune</address><p>Mon–Sat 9am–7pm</p><p>Call: <a href="tel:+919000000000">+91 90000 00000</a></p><h3>Full service</h3><p>Rs 600</p>'

describe('/app/{slug}/business-facts.json and llms.txt', () => {
  beforeEach(() => {
    files.clear()
    files.set('p1/snapshot.html', SNAP)
    files.set('p1/business-facts.json', JSON.stringify(extractFacts({ html: '<title>Spoke and Chain</title>', snapshot: SNAP, url: 'https://wyberai.com/app/spoke' })))
  })

  it('serves the facts as JSON to anyone', async () => {
    const res = await call('business-facts.json')
    expect(res.status).toBe(200)
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
    const j = await res.json()
    expect(j.schema).toBe('wyber-facts/1')
    expect(j.phones[0].value).toBe('+919000000000')
  })
  it('is 404 for a site published before this existed', async () => {
    files.delete('p1/business-facts.json')
    expect((await call('business-facts.json')).status).toBe(404)
  })
  it('puts the facts at the top of llms.txt, before the page text, and still works without them', async () => {
    const text = await (await call('llms.txt')).text()
    expect(text.indexOf('## Facts')).toBeGreaterThan(-1)
    expect(text.indexOf('## Facts')).toBeLessThan(text.indexOf('Shop 4, Baner Road, Pune', text.indexOf('## Facts') + 200))
    expect(text).toContain('- Phone: +919000000000')
    expect(text).toContain('Full service: 600 INR')
    files.delete('p1/business-facts.json')
    const plain = await (await call('llms.txt')).text()
    expect(plain).not.toContain('## Facts')
    expect(plain).toContain('Spoke and Chain')
  })
})
