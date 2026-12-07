// @vitest-environment node
// One test for each thing the founder and the live test round found on 7 Dec 2026, so none can come back unnoticed.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import { placeRule, localTrade } from './reference/local'
import { classifyIntent } from './intent'
import { isPhoneProject } from './is-phone-project'
import { playbookFor } from './reference/playbooks'
import { extractFactsFromText } from './build-spec/facts'
import { heroElement, repairDoubledHeadline } from './hero-replace'
import { sanitizeFiles } from './sanitize-files'
import { addBlock } from './design-blocks'
import { addNativeBlock, NATIVE_BLOCKS } from './native-blocks'
import { applyWords, blankNumbers, fillPrompt, readWords, safeWords, wordSlots } from './block-words'
import { GALLERY } from './component-gallery'

const read = (p: string) => readFileSync(p, 'utf8')

describe('a Pune bakery is understood as one', () => {
  it('knows what such a bakery sells, and that money is rupees', () => {
    const rule = placeRule('a website for a neighbourhood bakery in Pune')
    for (const item of ['Shrewsbury', 'cream rolls', 'khari', 'mawa', 'nankhatai']) expect(rule).toContain(item)
    expect(rule).toContain('never dollars')
    expect(localTrade('a bakery in Boston')).toBeNull()
  })
  it('is not treated as a restaurant', () => {
    expect(playbookFor('a bakery in Pune')?.id).toBe('bakery')
    expect(playbookFor('a cafe in Pune')?.id).toBe('restaurant')
  })
  it('takes the name written first in the request', () => {
    expect(extractFactsFromText('TEST Loaf House: a website for a bakery in Pune').name).toBe('Loaf House')
    expect(extractFactsFromText('Note: make it blue').name).toBeUndefined()
  })
})

describe('component words are about this business, with nothing made up', () => {
  const pricing = GALLERY.find(o => o.id === 'PricingSwitch')!
  it('throws away the sample prices', () => {
    const blank = blankNumbers('PricingSwitch', pricing.usage)
    expect(blank).not.toMatch(/\$\d/)
    expect(safeWords('PricingSwitch', 'Starter', '₹499 a month', 'Name: Loaf')).toBe('Ask us')
    expect(safeWords('PriceList', 'Mawa cake', '₹30', 'mawa cake ₹30 each')).toBe('₹30')
  })
  it('never writes a review for a customer', () => {
    expect(safeWords('ReviewRiver', 'They did what they said, on the day they said.', 'Best bakery in Pune, loved the cream rolls', '')).toBe('A customer’s words go here')
  })
  it('changes words only, never settings or code', () => {
    const usage = `<VersusTable title="Why choose us" us="Us" rows={[{ feature: 'Warranty', us: true }]} className="x" href="#a" />`
    const slots = wordSlots(usage)
    expect(slots.map(s => s.value)).toEqual(['Why choose us', 'Us', 'Warranty'])
    const out = applyWords(usage, slots, slots.map(() => 'a"b\'c'))
    expect(out).toContain('className="x"')
    // The result is still valid code, whatever the words held.
    expect(() => transformSync('const x = ' + out, { loader: 'tsx' })).not.toThrow()
  })
  it('accepts the reply however it is wrapped, and only when every slot is answered', () => {
    expect(readWords('Sure: {"1":"a","2":"b"}', 2)).toEqual(['a', 'b'])
    expect(readWords('{"1":"a"}', 2)).toBeNull()
    expect(readWords('["a","b"]', 2)).toEqual(['a', 'b'])
    expect(readWords('no', 2)).toBeNull()
  })
  it('tells the writer where the business is', () => {
    expect(fillPrompt('Price list', 'Name: Loaf House, a bakery in Pune', []).system).toContain('Shrewsbury')
  })
})

describe('the headline is not printed twice', () => {
  it('ignores the underlined words, which are already in it', () => {
    expect(heroElement('VideoHero', { headline: 'COPY.hero.headline', accent: 'COPY.hero.accent' })).toContain('headline={COPY.hero.headline}')
  })
  it('repairs pages saved with the mistake when they are built', () => {
    const bad = "<VideoHero headline={[COPY.hero.headline, COPY.hero.accent].filter(Boolean).join(' ')} />"
    expect(repairDoubledHeadline(bad)).toBe('<VideoHero headline={COPY.hero.headline} />')
    const out = sanitizeFiles({ 'src/App.tsx': { content: `export default function App() { return ${bad} }` } }) as Record<string, { content: string }>
    expect(out['src/App.tsx'].content).not.toContain('.join(')
  })
})

describe('adding components', () => {
  const site = "import { FooterSlim } from './wyber-sections'\nexport default function Site() {\n  return (\n    <div>\n      <FooterSlim brand=\"x\" />\n    </div>\n  )\n}\n"
  it('works on a SaaS, whose page is not App', () => {
    const r = addBlock({ 'src/Site.tsx': site, 'src/App.tsx': "window.addEventListener('hashchange', x)" }, 'CountStats')
    expect(r.ok && Object.keys(r.written)).toContain('src/Site.tsx')
  })
  it('does not add a second copy', () => {
    const first = addBlock({ 'src/App.tsx': site }, 'PriceList')
    if (!first.ok) throw new Error(first.reason)
    expect(addBlock({ 'src/App.tsx': first.written['src/App.tsx'] }, 'PriceList').ok).toBe(false)
  })
  it('does not put a block on every screen of an app', () => {
    expect(addBlock({ 'src/App.tsx': "window.addEventListener('hashchange', x)\n<main>\n</main>" }, 'CountStats').ok).toBe(false)
  })
})

describe('phone components', () => {
  const app = { 'App.tsx': 'x', 'screens/Home.tsx': 'export default function Home() {\n  return (\n    <Screen>\n      <Title />\n    </Screen>\n  )\n}\n' }
  it('go under the app’s own content, except the header', () => {
    const rate = addNativeBlock(app, 'RateUs')
    expect(rate.ok && rate.written['screens/Home.tsx'].indexOf('<RateUs')).toBeGreaterThan(app['screens/Home.tsx'].indexOf('<Title'))
    const head = addNativeBlock(app, 'MotionHero', 'Loaf House')
    expect(head.ok && head.written['screens/Home.tsx']).toContain('<MotionHero title="Loaf House" text="" />')
  })
  it('the header has no button unless it does something', () => {
    expect(NATIVE_BLOCKS.find(b => b.id === 'MotionHero')!.source).toContain('{onPress ? <Pressable')
  })
  it('are what the phone editor lists, exactly as it holds a project', () => {
    // No project_type, framework react-native, and the web starter file still there.
    const files = { 'src/App.tsx': 'Your app will appear here', 'App.tsx': "import { View } from 'react-native'" }
    expect(isPhoneProject({ framework: 'react-native' }, files)).toBe(true)
    expect(isPhoneProject({ framework: 'react-vite' }, files)).toBe(true)
    expect(isPhoneProject({ project_type: 'website' }, { 'src/App.tsx': 'x' })).toBe(false)
    expect(read('src/components/editor/MobileLayout.tsx')).toContain("framework: 'react-native'")
    expect(read('src/components/editor/DesignBlocks.tsx')).toContain('isPhoneProject(project, files)')
  })
})

describe('a first brief is built, not chatted about', () => {
  const brief = 'Sweet Crumb: a website for a neighbourhood bakery in Pune.'
  it('routes a first brief with no verb to the builder', () => {
    expect(classifyIntent(brief, false)).toBe('BUILD')
    expect(classifyIntent('what does it cost?', false)).toBe('CHAT')
    expect(read('src/components/editor/ChatPanel.tsx')).toContain('classifyIntent(content, !nothingBuilt)')
  })
  it('keeps the name the person wrote', () => {
    expect(extractFactsFromText(brief).name).toBe('Sweet Crumb')
  })
})

describe('the rest of the round', () => {
  it('saves one-click add-ons', () => {
    expect(read('src/components/editor/OneClickConnectors.tsx')).toContain('await persistProjectFiles(')
  })
  it('keeps a version in History for each component', () => {
    expect(read('src/app/api/projects/blocks/route.ts')).toContain("from('project_snapshots').insert(")
  })
})
