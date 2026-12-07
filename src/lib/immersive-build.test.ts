// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { makeImmersive, wantsImmersive } from './immersive-build'
import { planWebsite, renderWebsite } from './website-spec'
import { DEMOS } from './website-spec/demo-copy'
import { POST } from '@/app/api/web-bundle/route'
import { planSaas, renderSaas } from './saas-spec'
import { DEMO_SAAS, demoSiteCopy } from './saas-spec/demo-models'

const sites = DEMOS.map(d => renderWebsite(planWebsite(d.prompt, { seed: d.seed, facts: d.facts }), d.copy).files)

describe('a build that asks for motion gets it', () => {
  it('reads the request', () => {
    for (const p of ['immersive dental website', 'a cafe site with a video hero', 'animated landing page']) expect(wantsImmersive(p), p).toBe(true)
    for (const p of ['dental clinic website', 'simple site, no animations please', 'a list of videos we sell']) expect(wantsImmersive(p), p).toBe(false)
  })
  it('leaves a plain request alone', () => {
    expect(makeImmersive(sites[0], DEMOS[0].prompt, 'website')).toBe(sites[0])
  })
  it('puts a video first screen on every demo site that has one, and the site builds', async () => {
    let changed = 0
    for (const files of sites) {
      const out = makeImmersive(files, 'a website with a video hero', 'website')
      if (out === files) continue
      changed++
      expect(out['src/App.tsx']).toContain('<VideoHero')
      const res = await (await POST(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files: out, projectId: 'p' }) }))).json() as { error?: string }
      expect(res.error).toBeFalsy()
    }
    expect(changed).toBe(sites.length)
  }, 60_000)
})

describe('a SaaS asked for motion', () => {
  it('gets a moving first screen and still builds', async () => {
    const d = DEMO_SAAS[0]
    const spec = planSaas(d.prompt, { seed: 's1', currency: d.currency })
    const files = renderSaas(spec, d.model, demoSiteCopy(spec.site, d.copy), { immersive: true }).files
    expect(files['src/Site.tsx']).toContain('<AmbientHero')
    expect(renderSaas(spec, d.model, demoSiteCopy(spec.site, d.copy)).files['src/Site.tsx']).not.toContain('AmbientHero')
    const res = await (await POST(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files, projectId: 'p' }) }))).json() as { error?: string }
    expect(res.error).toBeFalsy()
  }, 60_000)
})
