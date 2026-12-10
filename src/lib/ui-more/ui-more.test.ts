import { describe, it, expect } from 'vitest'
import { ALL_PIECES, MORE_META, WEB_CATEGORIES, WYBER_UI_MORE_SOURCE } from './index'
import { WYBER_SECTIONS_SOURCE } from '../wyber-sections'
import { WYBER_IMMERSIVE_SOURCE } from '../wyber-immersive'
import { GALLERY, kindsOf } from '../component-gallery'

// The extra library has to be what it claims: real, priced inside the range the founder set, sorted by the kind of project, and above all not
// the same thing twice. A "new" component that is an old one with other colours is worth nothing to the person choosing.

// The kit's own source without the extra pieces, read back from the generated file.
const baseKit = async () => (await import('../wyber-ui-kit')).WYBER_UI_KIT_SOURCE.replace(WYBER_UI_MORE_SOURCE, '')

interface Fn { name: string; body: string }
function functionsOf(source: string): Fn[] {
  const out: Fn[] = []
  const re = /^export function ([A-Z][A-Za-z0-9]*)\b/gm
  const starts = [...source.matchAll(re)].map(m => ({ name: m[1], at: m.index! }))
  starts.forEach((s, i) => out.push({ name: s.name, body: source.slice(s.at, i + 1 < starts.length ? starts[i + 1].at : source.length) }))
  return out
}

/** What a component is made of, ignoring its words: the style words it uses and the order of its tags. */
function shape(body: string): { classes: Set<string>; tags: string[] } {
  const classes = new Set<string>()
  for (const m of body.matchAll(/className=(?:"([^"]*)"|\{([^}]*)\})/g)) for (const w of (m[1] ?? m[2] ?? '').match(/[a-z0-9:[\]/.%_-]{3,}/g) ?? []) classes.add(w)
  for (const m of body.matchAll(/cn\(([^)]*)\)/g)) for (const w of (m[1].match(/[a-z0-9:[\]/.%_-]{3,}/g) ?? [])) classes.add(w)
  const tags = [...body.matchAll(/<([A-Za-z][A-Za-z0-9]*)[\s>/]/g)].map(m => m[1])
  return { classes, tags }
}
const jaccard = (a: Set<string>, b: Set<string>) => { let both = 0; for (const x of a) if (b.has(x)) both++; return a.size + b.size - both === 0 ? 0 : both / (a.size + b.size - both) }
function lcsRatio(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0
  let prev = new Array(b.length + 1).fill(0)
  for (let i = 1; i <= a.length; i++) { const cur = new Array(b.length + 1).fill(0); for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]); prev = cur }
  return prev[b.length] / Math.max(a.length, b.length)
}

describe('the extra component library', () => {
  it('has pieces, each with a source that exports exactly its id', () => {
    expect(ALL_PIECES.length).toBeGreaterThan(0)
    for (const p of ALL_PIECES) expect(p.source, p.meta.id).toContain(`export function ${p.meta.id}(`)
  })
  it('is priced from 2 to 10 credits, a whole number, and suits at least one kind of project', () => {
    for (const m of MORE_META) {
      expect(Number.isInteger(m.credits) && m.credits >= 2 && m.credits <= 10, `${m.id} costs ${m.credits}`).toBe(true)
      expect(m.kinds.length, m.id).toBeGreaterThan(0)
      expect(WEB_CATEGORIES as readonly string[], m.id).toContain(m.category)
    }
  })
  it('prices by size: a big section costs more than a small piece', () => {
    const avg = (cat: string) => { const l = MORE_META.filter(m => m.category === cat); return l.length ? l.reduce((n, m) => n + m.credits, 0) / l.length : NaN }
    if (!Number.isNaN(avg('Buttons')) && !Number.isNaN(avg('Pricing'))) expect(avg('Buttons')).toBeLessThan(avg('Pricing'))
  })
  it('has no name, label or sentence used twice, and clashes with no existing component', async () => {
    const ids = MORE_META.map(m => m.id)
    expect(new Set(ids).size, 'a component id is used twice').toBe(ids.length)
    expect(new Set(MORE_META.map(m => m.label.toLowerCase())).size, 'a label is used twice').toBe(MORE_META.length)
    expect(new Set(MORE_META.map(m => m.blurb.toLowerCase())).size, 'a description is used twice').toBe(MORE_META.length)
    const existing = new Set([...functionsOf(await baseKit()), ...functionsOf(WYBER_SECTIONS_SOURCE), ...functionsOf(WYBER_IMMERSIVE_SOURCE)].map(f => f.name))
    for (const id of ids) expect(existing.has(id), `${id} already exists in the kit, the sections or the motion library`).toBe(false)
    const labels = GALLERY.map(o => o.label.toLowerCase())
    expect(new Set(labels).size, 'a gallery label is used twice').toBe(labels.length)
  })
  it('never repeats a design: no two pieces are made the same way', async () => {
    const mine = functionsOf(WYBER_UI_MORE_SOURCE).filter(f => MORE_META.some(m => m.id === f.name))
    const others = [...functionsOf(await baseKit()), ...functionsOf(WYBER_SECTIONS_SOURCE), ...functionsOf(WYBER_IMMERSIVE_SOURCE)]
    const shapes = new Map([...mine, ...others].map(f => [f.name, shape(f.body)] as const))
    const same: string[] = []
    for (let i = 0; i < mine.length; i++) {
      const a = shapes.get(mine[i].name)!
      if (a.classes.size < 6) continue // a tiny piece has too few parts to compare by shape
      for (const other of [...mine.slice(i + 1), ...others]) {
        const b = shapes.get(other.name)!
        if (b.classes.size < 6) continue
        if (jaccard(a.classes, b.classes) >= 0.8 && lcsRatio(a.tags, b.tags) >= 0.8) same.push(`${mine[i].name} / ${other.name}`)
      }
    }
    expect(same, `look the same: ${same.join(', ')}`).toEqual([])
  })
  it('puts every piece in the gallery with its kinds and its own price', () => {
    for (const m of MORE_META) {
      const o = GALLERY.find(g => g.id === m.id)
      expect(o, m.id).toBeTruthy()
      expect(kindsOf(o!), m.id).toEqual(m.kinds)
      expect(o!.credits, m.id).toBe(m.credits)
    }
  })
})
