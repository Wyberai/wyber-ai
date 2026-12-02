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
  it('lists what is not available yet, including WordPress, instead of offering it', () => {
    const list = techFacts('app').notAvailableYet.join(' | ')
    expect(list).toMatch(/Plain HTML/)
    expect(list).toMatch(/Vue/)
    expect(list).toMatch(/WordPress/)
    expect(techFacts('mobile').notAvailableYet.join(' ')).toMatch(/Flutter/)
  })
  it('renders the three parts as plain words', () => {
    const html = renderToStaticMarkup(createElement(TechnologyCard, { projectType: 'app' }))
    for (const part of ['Built with', 'Take it elsewhere', 'Not available yet', 'Feedback panel']) expect(html).toContain(part)
  })
  it('sits in the Developer-only part of the Knowledge panel, and is true to what the builder does', () => {
    expect(readFileSync('src/components/editor/KnowledgePanel.tsx', 'utf8')).toContain("{developer && Object.keys(files).length > 0 && <TechnologyCard")
    // The reason there is no picker: the build route does not read the project's framework.
    expect(readFileSync('src/app/api/generate/route.ts', 'utf8')).not.toMatch(/framework\s*===\s*'vanilla'/)
  })
})
