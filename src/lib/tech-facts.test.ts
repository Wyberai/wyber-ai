import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { techFacts } from './tech-facts'
import { TechnologyCard } from '@/components/editor/TechnologyCard'

describe('Technology card (Developer view)', () => {
  it('says what web and mobile projects are built with, and where they can go', () => {
    const web = techFacts('website')
    expect(web.builtWith).toMatch(/React 18 with Vite/)
    expect(web.takeItElsewhere.join(' ')).toMatch(/Next\.js/)
    expect(techFacts(undefined).builtWith).toBe(web.builtWith)
    expect(techFacts('mobile').builtWith).toMatch(/React Native with Expo/)
  })
  it('offers the downloads that exist and never also calls them missing', () => {
    const site = techFacts('website')
    expect(site.takeItElsewhere.join(' ')).toMatch(/Vue project/)
    expect(site.takeItElsewhere.join(' ')).toMatch(/WordPress theme/)
    expect(site.notAvailableYet.join(' ')).toMatch(/plain HTML/i)
    expect(site.notAvailableYet.join(' ')).not.toMatch(/Vue|WordPress/)
    expect(techFacts('app').takeItElsewhere.join(' ')).not.toMatch(/WordPress/)
    expect(techFacts('mobile', true).takeItElsewhere.join(' ')).toMatch(/Flutter/)
    expect(techFacts('mobile', true).notAvailableYet.join(' ')).not.toMatch(/Flutter/)
    expect(techFacts('mobile', false).notAvailableYet.join(' ')).toMatch(/Flutter/)
  })
  it('renders the parts as plain words', () => {
    const html = renderToStaticMarkup(createElement(TechnologyCard, { projectType: 'app' }))
    for (const part of ['Built with', 'Take it elsewhere', 'Not available yet', 'Feedback panel', 'Good to know']) expect(html).toContain(part)
  })
  it('answers what developers ask first: servers, packages and tests', () => {
    const web = techFacts('app').goodToKnow.join(' ')
    expect(web).toMatch(/no server code of its own/)
    expect(web).toMatch(/api\/ folder/)
    expect(web).toMatch(/your own Vercel account/)
    expect(web).toMatch(/package\.json/)
    expect(web).toMatch(/esm\.sh/)
    expect(web).toMatch(/No automated tests/)
    expect(techFacts('mobile').goodToKnow.join(' ')).toMatch(/WyberAi Go|APK/)
  })
  it('the packages claim matches the preview: unknown imports are loaded from esm.sh', () => {
    expect(readFileSync('src/lib/wyber-preview/engine.ts', 'utf8')).toContain('return { path: `https://esm.sh/${args.path}`, external: true }')
  })
  it('sits in the Developer-only part of the Knowledge panel, and is true to what the builder does', () => {
    expect(readFileSync('src/components/editor/KnowledgePanel.tsx', 'utf8')).toContain("{developer && Object.keys(files).length > 0 && <TechnologyCard")
    // The reason there is no picker: the build route does not read the project's framework.
    expect(readFileSync('src/app/api/generate/route.ts', 'utf8')).not.toMatch(/framework\s*===\s*'vanilla'/)
  })
})
