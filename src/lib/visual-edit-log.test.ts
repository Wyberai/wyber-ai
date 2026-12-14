import { describe, it, expect } from 'vitest'
import { changeBetween, describeClassEdit, describeTextEdit, elementWord, entryFor, entryFromFiles, undoEntry } from './visual-edit-log'
import { applyClassEdit, applyTextEdit, setColorClass, stepClass } from './visual-edit-apply'

describe('changeBetween', () => {
  it('finds the one changed piece', () => {
    expect(changeBetween('a <h1 className="x text-white">Hi</h1> b', 'a <h1 className="x text-primary">Hi</h1> b')).toEqual({ index: 24, before: 'white', after: 'primary' })
  })
  it('handles an insertion, a deletion and no change', () => {
    expect(changeBetween('abcd', 'abXcd')).toEqual({ index: 2, before: '', after: 'X' })
    expect(changeBetween('abXcd', 'abcd')).toEqual({ index: 2, before: 'X', after: '' })
    expect(changeBetween('same', 'same')).toBeNull()
  })
})

describe('plain-words labels', () => {
  it('names the element in words, not tags', () => {
    expect(elementWord('h1')).toBe('the headline')
    expect(elementWord('button')).toBe('a button')
    expect(elementWord('blink')).toBe('an element')
  })
  it('describes a text edit', () => {
    expect(describeTextEdit('h1', 'Double the patty', 'Order now')).toBe('Headline text: "Double the patty" → "Order now"')
    expect(describeTextEdit('p', 'a', 'b')).toBe('Text of a paragraph: "a" → "b"')
    expect(describeTextEdit('p', 'x'.repeat(80), 'y')).toContain('…')
  })
  it('describes colour, background, size, padding and radius changes', () => {
    expect(describeClassEdit('h1', 'font-display text-white', 'font-display text-destructive')).toEqual({ kind: 'colour', label: 'Text colour of the headline: white → destructive' })
    expect(describeClassEdit('button', 'bg-card p-4', 'bg-primary p-4').label).toBe('Background of a button: card → primary')
    expect(describeClassEdit('h2', 'text-3xl', 'text-4xl').label).toBe('Text size of a heading: 30 → 36 px')
    expect(describeClassEdit('div', 'p-4', 'p-6').label).toBe('Padding of a block: 16 → 24 px')
    expect(describeClassEdit('div', 'rounded-md', 'rounded-lg').label).toBe('Corner radius of a block: rounded-md → rounded-lg')
    expect(describeClassEdit('div', 'a', 'a b').kind).toBe('classes')
  })
  it('does not mistake a bracketed size for a colour', () => {
    expect(describeClassEdit('h1', 'text-[clamp(2rem,6vw,5rem)] text-white', 'text-[clamp(2rem,6vw,5rem)] text-primary').label).toBe('Text colour of the headline: white → primary')
    expect(describeClassEdit('h1', 'text-white', 'text-white text-[clamp(2rem,6vw,5rem)]').kind).toBe('classes')
  })
  it('shows an arbitrary colour as its value', () => {
    expect(describeClassEdit('p', 'text-foreground', 'text-[#c2410c]').label).toBe('Text colour of a paragraph: foreground → #c2410c')
  })
})

describe('undo', () => {
  const before = { 'src/a.tsx': { content: 'x\n<h1 className="font-display text-white">Hi</h1>\ny', language: 'tsx' }, 'src/b.tsx': 'untouched' }
  const after = { ...before, 'src/a.tsx': { content: 'x\n<h1 className="font-display text-primary">Hi</h1>\ny', language: 'tsx' } }
  const entry = entryFor('src/a.tsx', before, after, { kind: 'colour', label: 'Text colour of the headline: white → primary' })!

  it('records the change and takes exactly it back', () => {
    expect(entry).toMatchObject({ path: 'src/a.tsx', before: 'white', after: 'primary', kind: 'colour' })
    const r = undoEntry(after, entry)
    expect(r.ok).toBe(true)
    if (r.ok) { expect(r.files).toEqual(before); expect(r.files['src/b.tsx']).toBe('untouched') }
  })
  it('refuses, and changes nothing, when something later changed the same spot', () => {
    const later = { ...after, 'src/a.tsx': { content: 'x\n<h1 className="font-display text-destructive">Hi</h1>\ny' } }
    expect(undoEntry(later, entry)).toEqual({ ok: false, reason: 'changed-since' })
  })
  it('still finds the piece when lines were added above it, if it is there exactly once', () => {
    const shifted = { ...after, 'src/a.tsx': { content: '// new line\n' + (after['src/a.tsx'] as { content: string }).content } }
    const r = undoEntry(shifted, entry)
    expect(r.ok).toBe(true)
    if (r.ok) expect((r.files['src/a.tsx'] as { content: string }).content).toContain('text-white')
  })
  it('does not guess when the piece appears more than once and has moved', () => {
    const twice = { ...after, 'src/a.tsx': { content: 'primary primary ' + (after['src/a.tsx'] as { content: string }).content.replace('text-primary', 'text-zzz') } }
    expect(undoEntry(twice, entry)).toEqual({ ok: false, reason: 'changed-since' })
  })
  it('says so when the file is gone', () => {
    expect(undoEntry({ 'other.tsx': 'x' }, entry)).toEqual({ ok: false, reason: 'missing-file' })
  })
  it('returns null when a write changed nothing in that file', () => {
    expect(entryFor('src/b.tsx', before, after, { kind: 'text', label: 'x' })).toBeNull()
  })
  it('works for plain-string files and for text edits that grow or shrink the line', () => {
    const f1 = { 'a.tsx': '<p>Hello</p>' }, f2 = { 'a.tsx': '<p>Hello world</p>' }
    const e = entryFor('a.tsx', f1, f2, { kind: 'text', label: 'x' })!
    const r = undoEntry(f2, e)
    expect(r.ok && r.files['a.tsx']).toBe('<p>Hello</p>')
  })
})

describe('the real edit functions, logged and undone', () => {
  const classes = 'font-display text-[clamp(2rem,6vw,5rem)] leading-tight text-white'
  const src = `export default function App() {\n  return <h1 className="${classes}">Hi there</h1>\n}`
  const files = { 'src/App.tsx': { content: src, language: 'typescript' } }
  const loc = 'src/App.tsx:2'

  it('a colour change keeps the headline size, is described in words, and undoes to the exact original', () => {
    const next = setColorClass(classes, 'text', 'primary')
    expect(next).toContain('text-[clamp(2rem,6vw,5rem)]')
    const r = applyClassEdit(files, loc, classes, next)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const d = describeClassEdit('h1', classes, next)
    expect(d.label).toBe('Text colour of the headline: white → primary')
    const entry = entryFor('src/App.tsx', files, r.files, d)!
    expect(entry.before).toBe('white')
    const back = undoEntry(r.files, entry)
    expect(back.ok && back.files).toEqual(files)
  })

  it('a text change undoes to the exact original', () => {
    const r = applyTextEdit(files, loc, 'Hi there', 'Hello')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const entry = entryFor('src/App.tsx', files, r.files, { kind: 'text', label: describeTextEdit('h1', 'Hi there', 'Hello') })!
    expect(entry.label).toBe('Headline text: "Hi there" → "Hello"')
    const back = undoEntry(r.files, entry)
    expect(back.ok && back.files).toEqual(files)
  })

  it('several edits undo in any order when they touch different spots, and refuse when they touch the same spot', () => {
    const c1 = setColorClass(classes, 'text', 'primary')
    const a = applyClassEdit(files, loc, classes, c1); if (!a.ok) throw new Error('a')
    const e1 = entryFor('src/App.tsx', files, a.files, describeClassEdit('h1', classes, c1))!
    const t1 = applyTextEdit(a.files, loc, 'Hi there', 'Hello'); if (!t1.ok) throw new Error('t')
    const e2 = entryFor('src/App.tsx', a.files, t1.files, { kind: 'text', label: 'text' })!
    // Undo the colour first, while the later text edit stays.
    const u1 = undoEntry(t1.files, e1)
    expect(u1.ok).toBe(true)
    if (u1.ok) { const c = (u1.files['src/App.tsx'] as { content: string }).content; expect(c).toContain('text-white'); expect(c).toContain('Hello') }
    // A second colour change on the same spot makes the first colour edit's undo refuse.
    const c2 = setColorClass(c1, 'text', 'destructive')
    const b = applyClassEdit(t1.files, loc, c1, c2); if (!b.ok) throw new Error('b')
    expect(undoEntry(b.files, e1)).toEqual({ ok: false, reason: 'changed-since' })
    expect(undoEntry(b.files, e2).ok).toBe(true)
  })

  it('a size step is described in pixels', () => {
    const base = 'text-3xl text-foreground'
    const stepped = stepClass(base, 'text-size', 1)
    expect(describeClassEdit('h2', base, stepped).label).toBe('Text size of a heading: 30 → 36 px')
  })
})

describe('entryFromFiles finds the changed file by itself', () => {
  it('works whatever the file keys look like, including a leading slash', () => {
    const before = { '/src/App.tsx': { content: '<h1 className="text-white">Hi</h1>' }, '/src/b.tsx': { content: 'same' } }
    const after = { ...before, '/src/App.tsx': { content: '<h1 className="text-primary">Hi</h1>' } }
    const e = entryFromFiles(before, after, { kind: 'colour', label: 'x' })!
    expect(e.path).toBe('/src/App.tsx')
    const back = undoEntry(after, e)
    expect(back.ok && back.files).toEqual(before)
  })
  it('returns null when nothing changed', () => {
    const f = { 'a.tsx': 'x' }
    expect(entryFromFiles(f, { ...f }, { kind: 'text', label: 'x' })).toBeNull()
  })
})
