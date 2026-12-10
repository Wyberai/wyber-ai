import { describe, expect, it } from 'vitest'
import { thumbIsFresh, thumbPath } from './project-thumb'
import { allowRequest } from './screenshot-html'

describe('saved project pictures', () => {
  const ours = (ms: number) => `https://x.supabase.co/storage/v1/object/public/wyber-assets/${thumbPath('abc', ms)}`
  const iso = (ms: number) => new Date(ms).toISOString()
  it('has none when there is no address', () => { expect(thumbIsFresh(null, iso(1))).toBe(false) })
  it('always uses a published-site screenshot', () => { expect(thumbIsFresh('https://api.screenshotone.com/x.webp', iso(Date.now()))).toBe(true) })
  it('is fresh when no edit came after it was saved (saving it touches the project a few seconds later)', () => {
    const saved = 1_800_000_000_000
    expect(thumbIsFresh(ours(saved), iso(saved - 90 * 60_000))).toBe(true)
    expect(thumbIsFresh(ours(saved), iso(saved + 5_000))).toBe(true)
  })
  it('is old when an edit came well after it', () => {
    const saved = 1_800_000_000_000
    expect(thumbIsFresh(ours(saved), iso(saved + 600_000))).toBe(false)
  })
})

describe('what the picture-taking browser may fetch', () => {
  it('allows the usual CDNs and pictures from public https addresses', () => {
    expect(allowRequest('https://esm.sh/react@18.3.1', 'script')).toBe(true)
    expect(allowRequest('https://cdn.tailwindcss.com/', 'script')).toBe(true)
    expect(allowRequest('https://fonts.gstatic.com/s/x.woff2', 'font')).toBe(true)
    expect(allowRequest('https://images.unsplash.com/a.jpg', 'image')).toBe(true)
    expect(allowRequest('data:image/png;base64,AAAA', 'image')).toBe(true)
  })
  it('refuses internal addresses, plain http, and calls to other services', () => {
    expect(allowRequest('http://images.example.com/a.jpg', 'image')).toBe(false)
    expect(allowRequest('https://169.254.169.254/latest/meta-data/', 'image')).toBe(false)
    expect(allowRequest('https://localhost/a.png', 'image')).toBe(false)
    expect(allowRequest('https://service.internal/a.png', 'image')).toBe(false)
    expect(allowRequest('https://api.example.com/steal', 'fetch')).toBe(false)
    expect(allowRequest('https://api.example.com/steal', 'xhr')).toBe(false)
    expect(allowRequest('https://evil.example.com/p.js', 'script')).toBe(false)
  })
})
