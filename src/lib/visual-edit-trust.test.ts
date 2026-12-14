// Trust fixes of 14 Dec: text edits that cannot hit the wrong element, honest
// stepper values, and the in-page "own text" reader.
import { describe, it, expect } from 'vitest'
import { applyTextEdit, textEditBlock, stepPreview } from './visual-edit-apply'
import { WYBER_OWN_TEXT_SRC } from './wyber-preview/bridge'

const f = (content: string) => ({ content, language: 'typescript' })

const HERO = [
  'export function Hero() {',
  '  return (',
  '    <section>',
  '      <h1 className="text-5xl">Double the patty. Dip the rest.</h1>',
  '      <p className="text-lg">Indian and American burgers in Indiranagar, Bengaluru</p>',
  '      <button>Order</button>',
  '      <button>Order now</button>',
  '    </section>',
  '  )',
  '}',
].join('\n')

describe('applyTextEdit: unique-match guard', () => {
  it('changes only the heading when given the heading text', () => {
    const r = applyTextEdit({ 'src/sections.tsx': f(HERO) }, 'src/sections.tsx:4', 'Double the patty. Dip the rest.', 'Two patties. No excuses.')
    expect(r.ok).toBe(true)
    const out = (r.files['src/sections.tsx'] as { content: string }).content
    expect(out).toContain('<h1 className="text-5xl">Two patties. No excuses.</h1>')
    expect(out).toContain('Indian and American burgers in Indiranagar, Bengaluru</p>')
  })

  it('refuses the glued heading-plus-sentence the old box produced', () => {
    const glued = 'Double the patty. Dip the rest.Indian and American burgers in Indiranagar, Bengaluru'
    const r = applyTextEdit({ 'src/sections.tsx': f(HERO) }, 'src/sections.tsx:4', glued, 'Anything')
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('not-found')
    expect(r.files['src/sections.tsx']).toEqual(f(HERO))
  })

  it('refuses when the same words appear twice near the loc', () => {
    const src = '<div>\n  <a>Menu</a>\n  <a>Menu</a>\n</div>'
    const r = applyTextEdit({ 'src/a.tsx': f(src) }, 'src/a.tsx:2', 'Menu', 'Food')
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('ambiguous')
  })

  it('refuses when the words repeat across files and the loc is missing', () => {
    const r = applyTextEdit({ 'src/a.tsx': f('<b>Hi</b>'), 'src/b.tsx': f('<i>Hi</i>') }, null, 'Hi', 'Yo')
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('ambiguous')
  })

  it('never edits part of a longer sentence ("Order" is not inside "Order now")', () => {
    const r = applyTextEdit({ 'src/sections.tsx': f(HERO) }, 'src/sections.tsx:6', 'Order', 'Buy')
    expect(r.ok).toBe(true)
    const out = (r.files['src/sections.tsx'] as { content: string }).content
    expect(out).toContain('<button>Buy</button>')
    expect(out).toContain('<button>Order now</button>')
    const partial = applyTextEdit({ 'src/sections.tsx': f(HERO) }, 'src/sections.tsx:4', 'Dip the rest', 'X')
    expect(partial.ok).toBe(false)
  })

  it('refuses new text that would break the markup', () => {
    const r = applyTextEdit({ 'src/sections.tsx': f(HERO) }, 'src/sections.tsx:4', 'Double the patty. Dip the rest.', 'a <b> {c}')
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('unsafe-text')
  })
})

describe('textEditBlock', () => {
  const ok = { text: 'Hello', loc: 'src/a.tsx:3', locIsSelf: true, locCount: 1 }
  it('allows the element the loc points to', () => expect(textEditBlock(ok)).toBeNull())
  it('refuses a picked node that is not the loc element', () => expect(textEditBlock({ ...ok, locIsSelf: false })).toBe('not-the-element'))
  it('refuses a repeated element', () => expect(textEditBlock({ ...ok, locCount: 6 })).toBe('repeated'))
  it('refuses with no loc or no own text', () => {
    expect(textEditBlock({ ...ok, loc: null })).toBe('no-loc')
    expect(textEditBlock({ ...ok, text: '  ' })).toBe('no-text')
  })
})

describe('stepPreview', () => {
  it('shows padding 16 to 20 (the next notch)', () => {
    const up = stepPreview('p-4 flex', 'p', 1)
    expect([up.current, up.next, up.atEdge]).toEqual(['16', '20', false])
    expect(up.label).toBe('Padding 16 to 20 px')
    expect(stepPreview('p-4', 'p', -1).next).toBe('12')
  })
  it('uses the real computed value when the class list has no token', () => {
    const s = stepPreview('flex', 'text-size', 1, 18)
    expect(s.current).toBe('18')
    expect(s.next).toBe('20')
  })
  it('never steps the wrong way when the real value is off the end of the scale (72 px padding)', () => {
    const up = stepPreview('flex', 'p', 1, 72)
    expect([up.current, up.next, up.atEdge]).toEqual(['72', '72', true])
    expect(stepPreview('flex', 'p', -1, 72).next).toBe('64')
    expect(stepPreview('flex', 'p', 1, 8).next).toBe('12')
    expect(stepPreview('flex', 'p', -1, 8).next).toBe('4')
  })
  it('names radius steps and the full pill', () => {
    expect(stepPreview('rounded-xl', 'rounded', 1).label).toBe('Corner radius 12 to 16 px')
    expect(stepPreview('rounded-3xl', 'rounded', 1).next).toBe('full')
  })
  it('says so when the real value is already at the end (no padding, step down)', () => {
    const s = stepPreview('flex', 'p', -1, 0)
    expect([s.current, s.next, s.atEdge]).toEqual(['0', '0', true])
    expect(s.label).toContain('smallest')
  })
  it('says so at the end of a scale', () => {
    const s = stepPreview('p-16', 'p', 1)
    expect(s.atEdge).toBe(true)
    expect(s.label).toContain('largest')
  })
})

// ── the in-page reader, run on a tiny fake DOM ──────────────────────────────
type N = { nodeType: number; nodeValue?: string; tagName?: string; display?: string; firstChild?: N | null; nextSibling?: N | null; kids?: N[] }
const text = (v: string): N => ({ nodeType: 3, nodeValue: v })
const el = (tagName: string, display: string, ...kids: N[]): N => ({ nodeType: 1, tagName, display, kids })
function link(n: N): N {
  const kids = n.kids ?? []
  kids.forEach((k, i) => { link(k); k.nextSibling = kids[i + 1] ?? null })
  n.firstChild = kids[0] ?? null
  return n
}
const ownText = new Function(`${WYBER_OWN_TEXT_SRC}; return wyberOwnText`)() as (e: N, inl: (n: N) => boolean) => { text: string; hasBlock: boolean }
const inl = (n: N) => (n.display ?? '').startsWith('inline')

describe('in-page own-text reader', () => {
  it('a heading with inline spans and a br reads as one spaced line', () => {
    const h1 = link(el('H1', 'block', text('Double the patty.'), el('BR', 'inline'), el('SPAN', 'inline', text('Dip the rest.'))))
    expect(ownText(h1, inl)).toEqual({ text: 'Double the patty. Dip the rest.', hasBlock: false })
  })

  it('a container never reports its block children, so neighbours are not glued on', () => {
    const wrap = link(el('DIV', 'block',
      el('H1', 'block', text('Double the patty. Dip the rest.')),
      el('P', 'block', text('Indian and American burgers in Indiranagar, Bengaluru'))))
    expect(ownText(wrap, inl)).toEqual({ text: '', hasBlock: true })
  })

  it('inline pieces join the way the browser draws them', () => {
    const p = link(el('P', 'block', text('Hello '), el('SPAN', 'inline', text('world')), text('!')))
    expect(ownText(p, inl).text).toBe('Hello world!')
  })

  it('ignores scripts and styles', () => {
    const d = link(el('DIV', 'block', text('Hi'), el('SCRIPT', 'none', text('var x=1')), el('STYLE', 'none', text('a{}'))))
    expect(ownText(d, inl).text).toBe('Hi')
  })
})
