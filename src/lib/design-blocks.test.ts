// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { build } from 'esbuild'
import { addBlock, sectionsOnPage, swapSection } from './design-blocks'
import { GALLERY } from './component-gallery'
import { WYBER_SECTIONS_SOURCE } from './wyber-sections'
import { WYBER_UI_KIT_SOURCE } from './wyber-ui-kit'
import { WYBER_IMMERSIVE_SOURCE } from './wyber-immersive'

const page = `import { Button } from './wyber-ui'
import { FeaturesCards, FooterSlim, HeroCentered } from './wyber-sections'

export default function App() {
  return (
    <div>
      <HeroCentered headline="Fresh bread" sub="Every morning" />
      <main>
        <FeaturesCards title="What we bake" items={[]} />
      </main>
      <FooterSlim brand="Loaf" />
    </div>
  )
}
`
const files = { 'src/App.tsx': page }

/** Bundles the page with the real component libraries, so a broken tag or a missing name fails here. */
const compiles = async (app: string) => {
  const sources: Record<string, string> = { './App': app, './wyber-sections': WYBER_SECTIONS_SOURCE, './wyber-ui': WYBER_UI_KIT_SOURCE, './wyber-immersive': WYBER_IMMERSIVE_SOURCE }
  const out = await build({
    stdin: { contents: app, loader: 'tsx', resolveDir: process.cwd() }, bundle: true, write: false, jsx: 'automatic', logLevel: 'silent',
    plugins: [{ name: 'kit', setup(b) {
      b.onResolve({ filter: /^\.\/wyber-/ }, a => ({ path: a.path, namespace: 'kit' }))
      b.onLoad({ filter: /.*/, namespace: 'kit' }, a => ({ contents: sources[a.path], loader: 'tsx', resolveDir: process.cwd() }))
    } }],
  })
  return out.errors.length === 0
}

describe('swapping a section', { timeout: 60_000 }, () => {
  it('lists what is on the page, in order, with the other designs of each kind', () => {
    const found = sectionsOnPage(files)
    expect(found.map(f => f.option.id)).toEqual(['HeroCentered', 'FeaturesCards', 'FooterSlim'])
    expect(found[0].others.map(o => o.id)).toContain('HeroEditorial')
    expect(found[0].others.map(o => o.id)).not.toContain('HeroCentered')
  })
  it('changes the design and keeps the words', async () => {
    const r = swapSection(files, 'src/App.tsx', 'FeaturesCards', 'FeaturesBento')
    if (!r.ok) throw new Error(r.reason)
    const next = r.written['src/App.tsx']
    expect(next).toContain('<FeaturesBento title="What we bake"')
    expect(next).not.toContain('FeaturesCards')
    expect(await compiles(next)).toBe(true)
  })
  it('works for every design on offer', async () => {
    for (const from of ['HeroCentered', 'FeaturesCards', 'FooterSlim']) {
      for (const to of sectionsOnPage(files).find(p => p.option.id === from)!.others) {
        const r = swapSection(files, 'src/App.tsx', from, to.id)
        expect(r.ok, to.id).toBe(true)
        if (r.ok) expect(await compiles(r.written['src/App.tsx']), to.id).toBe(true)
      }
    }
  }, 180_000) // 14 s alone, over a minute when the whole suite runs at once
  it('refuses to swap a hero for a footer', () => {
    expect(swapSection(files, 'src/App.tsx', 'HeroCentered', 'FooterGiant').ok).toBe(false)
  })
  it('updates an old copy of the sections that lacks the new design', () => {
    const r = swapSection({ ...files, 'src/wyber-sections.tsx': 'export function HeroCentered() {}' }, 'src/App.tsx', 'HeroCentered', 'HeroEditorial')
    expect(r.ok && r.written['src/wyber-sections.tsx']).toBe(WYBER_SECTIONS_SOURCE)
  })
})

describe('adding a block', () => {
  it('adds every block above the footer and the page still builds', async () => {
    // What the page already has is refused as a duplicate, so those are left out.
    for (const option of GALLERY.filter(o => o.category !== 'Header' && o.category !== 'Footer' && !page.includes('<' + o.id + ' '))) {
      const r = addBlock(files, option.id)
      expect(r.ok, option.id + ' ' + (r.ok ? '' : r.reason)).toBe(true)
      if (!r.ok) continue
      const next = r.written['src/App.tsx']
      expect(next.indexOf('{/* ' + option.label), option.id).toBeLessThan(next.indexOf('<FooterSlim brand'))
      expect(await compiles(next), option.id).toBe(true)
    }
  }, 300_000)
  it('says so when there is nowhere safe to add', () => {
    expect(addBlock({ 'src/App.tsx': 'export default () => <Router />' }, 'Card').ok).toBe(false)
  })
  it('does not clash with the page’s own component of the same name', () => {
    expect(addBlock({ 'src/App.tsx': "import { Card } from './my-card'\nexport default () => <main>\n<Card />\n</main>\n" }, 'Card').ok).toBe(false)
  })
  it('refuses a second header and a phone app', () => {
    expect(addBlock(files, 'HeaderBar').ok).toBe(false)
    expect(addBlock({ 'src/App.tsx': "import { View } from 'react-native'\n<main></main>" }, 'Card').ok).toBe(false)
  })
})
