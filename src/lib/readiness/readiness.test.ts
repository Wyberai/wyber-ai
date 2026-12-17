import { describe, expect, it } from 'vitest'
import { computeReadiness, kindOf } from './index'

const GOOD_SITE = {
  'index.html': { content: '<html><head><title>Sharma Bicycle Repairs, Baner Pune</title><meta name="description" content="Full service, puncture repair and custom builds in Baner."><meta property="og:title" content="Sharma Bicycle Repairs"><meta property="og:image" content="/og.png"></head><body><div id="root"></div></body></html>' },
  'src/App.tsx': { content: "import { useState } from 'react'\nexport default function App() { return <main><h1>Sharma Bicycle Repairs</h1><p>Full service from 600 rupees.</p><a href=\"tel:+919876543210\">Call us</a><a href=\"https://wa.me/919876543210\">WhatsApp</a><form><label htmlFor=\"n\">Name</label><input id=\"n\" /></form><a href=\"/privacy\">Privacy</a><p>What our customers say</p><script>gtag('config','G-1')</script></main> }" },
}
const BARE_SITE = {
  'src/App.tsx': { content: "export default function App() { return <main><h1>Lorem ipsum</h1><p>Call 555-1234 or you@example.com</p></main> }" },
}
const MOBILE_BARE = { 'App.tsx': { content: "import { View, Text } from 'react-native'\nexport default function App() { return <View><Text>Lorem ipsum</Text></View> }" } }
const MOBILE_GOOD = {
  'app.json': { content: '{"expo":{"name":"Chai Tab","slug":"chai-tab","version":"1.0.0","icon":"./icon.png","splash":{"image":"./s.png"},"ios":{"bundleIdentifier":"com.chai.tab"},"android":{"package":"com.chai.tab"},"privacyPolicy":"https://chai.example.com/privacy"}}' },
  'App.tsx': { content: "import AsyncStorage from '@react-native-async-storage/async-storage'\nimport * as Sentry from 'sentry-expo'\nexport default function App() { return null }" },
}

describe('readiness', () => {
  it('scores a finished site well above a bare one, and says what is missing', () => {
    const good = computeReadiness({ kind: 'website', name: 'Sharma', files: GOOD_SITE, publishedUrl: 'https://sharma.example.com' })
    const bare = computeReadiness({ kind: 'website', name: 'Sharma', files: BARE_SITE, publishedUrl: null })
    expect(good.percent).toBeGreaterThan(bare.percent + 25)
    expect(bare.verdict).toBe('not-ready')
    expect(bare.missing.map(m => m.id)).toEqual(expect.arrayContaining(['not-published', 'placeholder-contact']))
    expect(bare.missing[0].severity === 'critical' || bare.missing[0].severity === 'high').toBe(true)
  })

  it('leaves out what does not apply: no payment part for a site that sells nothing, no data part for one that collects nothing', () => {
    const r = computeReadiness({ kind: 'app', name: 'Notes', files: { 'src/App.tsx': { content: 'export default function App() { return <main>Notes</main> }' } }, publishedUrl: null })
    expect(r.areas.find(a => a.id === 'money')).toBeUndefined()
    expect(r.areas.find(a => a.id === 'data')).toBeUndefined()
    expect(r.areas.reduce((n, a) => n + a.weight, 0)).toBeGreaterThan(0)
  })

  it('counts the payment part when the project sells something', () => {
    const r = computeReadiness({ kind: 'saas', name: 'Fees', files: { 'src/App.tsx': { content: 'export default function App() { return <main><h2>Pro plan</h2><p>999 per month</p><button>Subscribe</button></main> }' } }, publishedUrl: null })
    expect(r.areas.find(a => a.id === 'money')).toBeDefined()
  })

  it('judges a phone app by phone things, not website things', () => {
    const bare = computeReadiness({ kind: 'mobile', name: 'Chai', files: MOBILE_BARE, publishedUrl: null })
    const good = computeReadiness({ kind: 'mobile', name: 'Chai', files: MOBILE_GOOD, publishedUrl: null })
    expect(bare.areas.map(a => a.id)).toEqual(expect.arrayContaining(['identity', 'assets', 'listing', 'crash']))
    expect(bare.areas.find(a => a.id === 'found')).toBeUndefined()
    expect(bare.missing.map(m => m.id)).toEqual(expect.arrayContaining(['no-config', 'no-privacy']))
    expect(good.percent).toBeGreaterThan(bare.percent + 20)
    expect(good.missing.map(m => m.id)).not.toContain('no-config')
  })

  it('suggests what to add next, only what is not there yet, and different things for each kind', () => {
    const site = computeReadiness({ kind: 'website', name: 'x', files: BARE_SITE, publishedUrl: null })
    expect(site.next.map(n => n.id)).toEqual(expect.arrayContaining(['analytics', 'reviews']))
    const good = computeReadiness({ kind: 'website', name: 'x', files: GOOD_SITE, publishedUrl: null })
    expect(good.next.map(n => n.id)).not.toContain('analytics')
    expect(computeReadiness({ kind: 'mobile', name: 'x', files: MOBILE_BARE, publishedUrl: null }).next.map(n => n.id)).toContain('push')
    expect(computeReadiness({ kind: 'saas', name: 'x', files: BARE_SITE, publishedUrl: null }).next.map(n => n.id)).toContain('billing')
  })

  it('always says what it did not check, and keeps the number in range', () => {
    for (const kind of ['website', 'app', 'saas', 'mobile'] as const) {
      const r = computeReadiness({ kind, name: 'x', files: BARE_SITE, publishedUrl: null })
      expect(r.percent).toBeGreaterThanOrEqual(0)
      expect(r.percent).toBeLessThanOrEqual(100)
      expect(r.notChecked.length).toBeGreaterThan(0)
    }
  })

  it('works out the kind from how the project was made', () => {
    expect(kindOf('website', false)).toBe('website')
    expect(kindOf('saas', false)).toBe('saas')
    expect(kindOf('web', false)).toBe('app')
    expect(kindOf(null, false)).toBe('app')
    expect(kindOf('web', true)).toBe('mobile')
    expect(kindOf('mobile', false)).toBe('mobile')
  })
})
