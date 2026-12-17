import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { GALLERY } from './component-gallery'
import { WYBER_SECTIONS_SOURCE, WYBER_SECTION_NAMES } from './wyber-sections'

// Step 4 of the intent-layer plan: new design work must be proven to reach builds. A section design that exists but cannot be chosen by
// the website builder, or cannot be seen in the gallery, is wasted work nobody would notice. These tests make that visible.

const NOT_DESIGNS = new Set(['AnchorMorph', 'withViewTransition']) // helpers that every site uses, not designs a person picks
const designs = WYBER_SECTION_NAMES.filter(n => !NOT_DESIGNS.has(n))
const renderer = readFileSync('src/lib/website-spec/render-app.ts', 'utf8')
// Designs that need material only the owner has (real results shown with the patient's consent, the dentist's own name and photo, the clinic's
// real insurance list). A build has no honest way to invent these, so they are for the gallery and for people adding them by hand, not for the
// automatic builder. Keep this list short and exact: a new design must reach builds, or be named here with its reason.
const NEEDS_OWNER_MATERIAL = new Set(['BeforeAfter', 'ProfileCard', 'CoverageBlock'])
// Designs added on 10 December to widen the structural parts of a page. They are in the gallery and can be swapped in with one click, but the
// automatic builder does not draw them yet: adding them to its seeded choice would change which layout every existing seed gets, so that is
// a separate change with its own check of what it does to saved builds. Take a name off this list the day the renderer uses it (the test below
// fails until you do).
const GALLERY_FIRST = new Set([
  'HeaderTwoTier', 'HeaderMenuOnly', 'HeroStats', 'HeroLead', 'HeroMosaic', 'FeaturesZigzag', 'FeaturesTabs', 'FeaturesChecklist',
  'StepsRail', 'StepsRows', 'AboutFacts', 'AboutValues', 'AboutQuote', 'FaqColumns', 'FaqSearch', 'ContactCards', 'ContactBand',
  'CtaStrip', 'CtaChecklist', 'FooterColumns', 'FooterCentered', 'FooterSignup',
])

describe('every section design the library exports', () => {
  it('is on the allowed list, so a new export cannot slip in unnoticed', () => {
    const exported = [...WYBER_SECTIONS_SOURCE.matchAll(/^export function ([A-Z][A-Za-z0-9]+)\(/gm)].map(m => m[1])
    expect([...exported].sort()).toEqual([...WYBER_SECTION_NAMES].filter(n => exported.includes(n)).sort())
    for (const name of exported) expect(WYBER_SECTION_NAMES as readonly string[], `${name} is exported but not on WYBER_SECTION_NAMES`).toContain(name)
  })
  it('can be chosen by the website builder (the renderer names it)', () => {
    const unreachable = designs.filter(n => !NEEDS_OWNER_MATERIAL.has(n) && !GALLERY_FIRST.has(n) && !renderer.includes(n))
    expect(unreachable, `listed designs the renderer never uses: ${unreachable.join(', ')}`).toEqual([])
  })
  it('keeps the owner-material list exact: each is a real design and none is quietly used by the builder', () => {
    for (const n of NEEDS_OWNER_MATERIAL) { expect(designs as readonly string[]).toContain(n); expect(renderer.includes(n), n + ' is used by the builder, so take it off the list').toBe(false) }
  })
  it('keeps the gallery-first list exact: each is a real design, and none is already used by the builder', () => {
    for (const n of GALLERY_FIRST) { expect(designs as readonly string[]).toContain(n); expect(renderer.includes(n), n + ' is used by the builder now, so take it off the gallery-first list').toBe(false) }
  })
  it('is shown in the design gallery', () => {
    const shown = new Set(GALLERY.map(o => o.id))
    const missing = designs.filter(n => !shown.has(n))
    expect(missing, `designs missing from the gallery: ${missing.join(', ')}`).toEqual([])
  })
  it('and the gallery shows nothing the builder cannot use', () => {
    const known = new Set(designs)
    const extra = GALLERY.filter(o => !o.from).map(o => o.id).filter(id => !known.has(id as never))
    expect(extra, `gallery entries that are not designs: ${extra.join(', ')}`).toEqual([])
  })
})
