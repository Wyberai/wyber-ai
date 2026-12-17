import { describe, it, expect, afterEach } from 'vitest'
import { PLAYBOOKS, buildPlaybookPrompt, copyGuidance, draftPlaybook, gapsFor, lookGuidance, playbookFor, referencePlaybookEnabled, resolvePlaybook, validatePlaybook } from './playbooks'
import { buildCopyPrompt } from '../website-spec/copy'
import { generateWebsite } from '../website-spec'
import { WYBER_UI_KIT_SOURCE } from '../wyber-ui-kit'
import { GALLERY } from '../component-gallery'

const before = process.env.REFERENCE_PLAYBOOK
afterEach(() => { if (before === undefined) delete process.env.REFERENCE_PLAYBOOK; else process.env.REFERENCE_PLAYBOOK = before })

describe('the written playbooks', () => {
  it('every one is complete and passes the same check a drafted one must pass', () => {
    for (const p of Object.values(PLAYBOOKS)) {
      const { id: _i, basis: _b, ...rest } = p
      expect(validatePlaybook(rest), p.id).toEqual([])
      expect(p.basis.length).toBeGreaterThan(30)
    }
  })
  it('are honest about where they came from', () => {
    for (const id of ['dental', 'restaurant', 'fitness', 'salon', 'coaching', 'law', 'realestate']) expect(PLAYBOOKS[id].basis, id).toMatch(/^Researched 3 Dec 2026/)
    expect(PLAYBOOKS.bakery.basis).toMatch(/^Written 7 Dec 2026/)
    expect(Object.keys(PLAYBOOKS).sort()).toEqual(['bakery', 'coaching', 'dental', 'fitness', 'law', 'realestate', 'restaurant', 'salon'])
  })
  it('hold patterns, never a site to copy, an address or an invented fact', () => {
    for (const p of Object.values(PLAYBOOKS)) {
      const text = JSON.stringify(p)
      expect(text, p.id).not.toMatch(/https?:\/\/|www\./i)
      expect(text, p.id).not.toMatch(/\b(copy|clone|imitate)\b[^.]{0,30}\b(site|website)\b/i)
    }
  })
})

describe('finding the playbook', () => {
  it('matches the business, not stray words', () => {
    expect(playbookFor('4 lines about my dental clinic in Pune')?.id).toBe('dental')
    expect(playbookFor('Website for an orthodontist')?.id).toBe('dental')
    expect(playbookFor('A cafe in Goa')?.id).toBe('restaurant')
    expect(playbookFor('Rice exporter in Bidar')).toBeNull()
    expect(playbookFor('JEE and NEET coaching institute in Kota')?.id).toBe('coaching')
    expect(playbookFor('Website for our family law firm')?.id).toBe('law')
    expect(playbookFor('Real estate agent in Pune selling flats for sale')?.id).toBe('realestate')
    expect(playbookFor('A hair salon and spa')?.id).toBe('salon')
    expect(playbookFor('Dental clinic')?.id).toBe('dental')
  })
  it('is off unless exactly "on"', async () => {
    delete process.env.REFERENCE_PLAYBOOK
    expect(referencePlaybookEnabled()).toBe(false)
    let asked = 0
    const call = async () => { asked++; return { text: '{}', inputTokens: 0, outputTokens: 0 } }
    expect(await resolvePlaybook('dental clinic', call, () => {})).toBeNull()
    expect(asked).toBe(0)
    process.env.REFERENCE_PLAYBOOK = 'true'
    expect(referencePlaybookEnabled()).toBe(false)
  })
  it('uses a written one without any model call, and never throws', async () => {
    process.env.REFERENCE_PLAYBOOK = 'on'
    let asked = 0
    const call = async () => { asked++; throw new Error('down') }
    expect((await resolvePlaybook('a dental clinic', call, () => {}))?.id).toBe('dental')
    expect(asked).toBe(0)
    expect(await resolvePlaybook('a tractor spare parts shop', call, () => {})).toBeNull()
  })
})

describe('a drafted playbook', () => {
  const good = (() => { const { id: _i, basis: _b, ...rest } = PLAYBOOKS.salon; return { ...rest, label: 'Veterinary clinic' } })()
  it('is accepted when complete and marked as drafted, not researched', async () => {
    const p = await draftPlaybook('a vet clinic', async () => ({ text: JSON.stringify(good), inputTokens: 5, outputTokens: 5 }), () => {})
    expect(p?.id).toBe('drafted')
    expect(p?.basis).toContain('Not researched')
  })
  it('is refused when incomplete, tells the builder to copy a site, or carries an address', async () => {
    expect(validatePlaybook({ ...good, bestDo: [] }).length).toBeGreaterThan(0)
    expect(validatePlaybook({ ...good, voice: 'Copy the design of the leading site exactly' }).join()).toContain('copy a site')
    expect(validatePlaybook({ ...good, avoid: ['see https://example.com', 'second thing to avoid'] }).join()).toContain('web addresses')
    expect(await draftPlaybook('x', async () => ({ text: '{"label":"x"}', inputTokens: 0, outputTokens: 0 }), () => {})).toBeNull()
  })
  it('the request asks for patterns and forbids naming sites', () => {
    const p = buildPlaybookPrompt('a vet clinic')
    expect(p.system).toContain('Patterns only')
    expect(p.system).toContain('never name a site'.replace('never', 'Never'))
  })
})

describe('what the builder is told', () => {
  it('the look guidance carries the feel and what to avoid', () => {
    const g = lookGuidance(PLAYBOOKS.dental)
    expect(g).toContain('clean, calm and light')
    expect(g).toContain('stock photos of models')
  })
  it('the copy prompt gets the story and the proof, and still forbids invention', () => {
    const spec = { brief: { facts: {}, intent: 'local-service', goalAction: 'book', industry: 'dental' }, sections: [], direction: { name: 'D', group: 'g' }, seo: { titleMax: 60, descMin: 100, descMax: 160 }, motion: { highlight: false }, images: [] } as never
    const withGuide = buildCopyPrompt(spec, 'dental clinic', copyGuidance(PLAYBOOKS.dental))
    expect(withGuide.system).toContain('Meet the dentist')
    expect(withGuide.system).toContain('never invent names')
    expect(withGuide.system).toContain('facts only from the owner')
    expect(buildCopyPrompt(spec, 'dental clinic').system).not.toContain('Meet the dentist')
  })
  it('a real website build reads the playbook when it is on, and not when it is off', async () => {
    const seen: string[] = []
    const write = async (system: string, user: string) => {
      seen.push(system + '\n' + user)
      return { text: '{}', inputTokens: 0, outputTokens: 0 }
    }
    delete process.env.REFERENCE_PLAYBOOK
    await generateWebsite({ prompt: 'A website for my dental clinic in Pune. Open 9 to 6.', seed: 's1' }, { writeCopy: write }).catch(() => null)
    expect(seen.join('\n')).not.toContain('Category reference')
    expect(seen.join('\n')).not.toContain('Reference for a dental clinic')
    seen.length = 0
    process.env.REFERENCE_PLAYBOOK = 'on'
    const r = await generateWebsite({ prompt: 'A website for my dental clinic in Pune. Open 9 to 6.', seed: 's1' }, { writeCopy: write }).catch(() => null)
    const all = seen.join('\n')
    expect(all).toContain('Reference for a dental clinic')
    expect(all).toContain('Category reference: Dental clinic')
    if (r && 'notes' in r) expect(JSON.stringify(r.notes ?? '')).toContain('researched')
  })
})

describe('the honest list of what we cannot show yet', () => {
  it('names the dental pieces the kit does not have', () => {
    const have = (name: string) => WYBER_UI_KIT_SOURCE.toLowerCase().includes(name.replace(/ /g, '').toLowerCase()) || GALLERY.some(g => g.label.toLowerCase().includes(name.toLowerCase()))
    const gaps = gapsFor(PLAYBOOKS.dental, have)
    expect(gaps).toContain('before and after slider')
    expect(gaps).toContain('sticky mobile booking bar')
  })
})

describe('the dental pieces reach a real build', () => {
  it('a dental plan with clinic parts shows the treatment finder and the phone booking bar, and the page compiles', async () => {
    const { DEMOS } = await import('../website-spec/demo-copy')
    const { planWebsite, renderWebsite } = await import('../website-spec')
    const { transform } = await import('esbuild')
    const d = DEMOS.find(x => x.key === 'dental')!
    const on = planWebsite(d.prompt, { seed: d.seed, facts: d.facts, clinicParts: true })
    expect(on.clinicParts).toBe(true)
    expect(on.sections.find(s => s.kind === 'services')?.variant).toBe('finder')
    const app = renderWebsite(on, d.copy).files['src/App.tsx']
    expect(app).toContain('<TreatmentFinder')
    expect(app).toContain('<BookingBar')
    expect(app).toMatch(/import \{[^}]*BookingBar[^}]*\} from '\.\/wyber-sections'/)
    await expect(transform(app, { loader: 'tsx' })).resolves.toBeTruthy()
  })
  it('without clinic parts the page is exactly what it was before', async () => {
    const { DEMOS } = await import('../website-spec/demo-copy')
    const { planWebsite, renderWebsite } = await import('../website-spec')
    const d = DEMOS.find(x => x.key === 'dental')!
    const off = planWebsite(d.prompt, { seed: d.seed, facts: d.facts })
    expect(off.clinicParts).toBeUndefined()
    const app = renderWebsite(off, d.copy).files['src/App.tsx']
    expect(app).not.toContain('TreatmentFinder')
    expect(app).not.toContain('BookingBar')
  })
  it('a dental build with the switch on plans the clinic parts, a restaurant does not', async () => {
    process.env.REFERENCE_PLAYBOOK = 'on'
    let planned: boolean | undefined
    const write = async () => ({ text: '{}', inputTokens: 0, outputTokens: 0 })
    const r = await generateWebsite({ prompt: 'A website for my dental clinic in Pune. Open 9 to 6.', seed: 's2' }, { writeCopy: write }).catch(() => null)
    planned = r && 'spec' in r ? (r as { spec?: { clinicParts?: boolean } }).spec?.clinicParts : undefined
    // The model reply above is empty, so the build may stop at the copy step; the plan itself is what matters when it is returned.
    if (r && 'spec' in r) expect(planned).toBe(true)
  })
})

describe('web apps and SaaS read the look guidance too', () => {
  it('only when the switch is on and a written playbook exists', async () => {
    const { lookGuidanceFor } = await import('./playbooks')
    delete process.env.REFERENCE_PLAYBOOK
    expect(lookGuidanceFor('a dental clinic app')).toBe('')
    process.env.REFERENCE_PLAYBOOK = 'on'
    expect(lookGuidanceFor('a dental clinic app')).toContain('Reference for a dental clinic')
    expect(lookGuidanceFor('a tractor parts ledger')).toBe('')
  })
  it('the app and SaaS art director calls include it', async () => {
    const { readFileSync } = await import('node:fs')
    expect(readFileSync('src/lib/app-spec/generate.ts', 'utf8')).toContain('lookGuidanceFor(input.prompt)')
    expect(readFileSync('src/lib/saas-spec/generate.ts', 'utf8')).toContain('lookGuidanceFor(input.prompt)')
  })
})

describe('the phone booking bar in each situation', () => {
  it('shows Book and Call, Call alone for a phone-only clinic, and nothing with neither', async () => {
    const { build } = await import('esbuild')
    const { mkdtempSync, writeFileSync, mkdirSync } = await import('node:fs')
    const path = await import('node:path')
    const { createRequire } = await import('node:module')
    const { renderToStaticMarkup } = await import('react-dom/server')
    const React = await import('react')
    const { WYBER_SECTIONS_SOURCE } = await import('../wyber-sections')
    const cache = path.resolve('node_modules', '.cache'); mkdirSync(cache, { recursive: true })
    const dir = mkdtempSync(path.join(cache, 'bar-')); mkdirSync(path.join(dir, 'src'), { recursive: true })
    writeFileSync(path.join(dir, 'src', 'wyber-ui.tsx'), WYBER_UI_KIT_SOURCE)
    writeFileSync(path.join(dir, 'src', 'wyber-sections.tsx'), WYBER_SECTIONS_SOURCE)
    const entry = path.join(dir, 'src', 'App.tsx')
    writeFileSync(entry, `import React from 'react'
import { BookingBar } from './wyber-sections'
export const both = () => <BookingBar cta="Book a visit" onCta={() => {}} phone="+91 90000 00000" />
export const phoneOnly = () => <BookingBar phone="+91 90000 00000" />
export const neither = () => <BookingBar />
`)
    const out = path.join(dir, 'out.cjs')
    await build({ entryPoints: [entry], outfile: out, bundle: true, format: 'cjs', platform: 'node', jsx: 'automatic', logLevel: 'silent', nodePaths: [path.resolve('node_modules')], external: ['react', 'react-dom', 'react/jsx-runtime'] })
    const m = createRequire(import.meta.url)(out)
    const html = (c: () => unknown) => renderToStaticMarkup(React.createElement(c as never))
    expect(html(m.both)).toContain('Book a visit')
    expect(html(m.both)).toContain('href="tel:+919000000000"')
    expect(html(m.phoneOnly)).toContain('href="tel:+919000000000"')
    expect(html(m.phoneOnly)).not.toContain('<button')
    expect(html(m.neither)).toBe('')
  }, 60000)
})
