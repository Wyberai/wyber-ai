import { describe, it, expect, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { EditStackView, ago } from './VisualEditStack'
import { HealthNotes, healthText } from './HealthNotes'
import { useVisualEditLog } from '@/store/visual-edit-log'
import { EDITOR_PREVIEW_STRINGS } from '@/lib/i18n/dict/editor-preview'
import type { EditEntry } from '@/lib/visual-edit-log'
import type { Finding } from '@/lib/page-health'

const ok = () => 'ok' as const
const t = (k: string) => EDITOR_PREVIEW_STRINGS.en[k] ?? k
const entry = (n: number, label: string): EditEntry => ({ id: 'e' + n, at: Date.now() - n * 1000, kind: 'colour', label, path: 'src/a.tsx', index: 1, before: 'a', after: 'b' })

describe('the Edits button and list', () => {
  beforeEach(() => useVisualEditLog.setState({ byProject: {}, open: false }))
  const view = (entries: EditEntry[], open = false, notice: { ok: boolean; text: string } | null = null) => renderToStaticMarkup(createElement(EditStackView, { entries, open, notice, onToggle: () => {}, onUndo: () => {}, t }))

  it('shows nothing until there is an edit', () => {
    expect(view([])).toBe('')
  })
  it('shows a button with the count, and no list until it is opened', () => {
    const html = view([entry(2, 'Headline text: "a" → "b"'), entry(1, 'Text size of a heading: 30 → 36 px')])
    expect(html).toContain('Edits (2)')
    expect(html).not.toContain('Your edits')
  })
  it('lists every edit in plain words, newest first, each with an Undo', () => {
    const html = view([entry(2, 'first edit'), entry(1, 'second edit')], true)
    expect(html).toContain('Your edits')
    expect(html.indexOf('second edit')).toBeLessThan(html.indexOf('first edit'))
    expect((html.match(/>Undo</g) ?? []).length).toBe(2)
    expect(html).toContain('Undo last')
    expect(html).toContain('src/a.tsx')
  })
  it('shows the result of an undo, good or bad', () => {
    expect(view([entry(1, 'x')], true, { ok: false, text: 'This part has changed since, so it was left alone.' })).toContain('left alone')
    expect(view([entry(1, 'x')], true, { ok: true, text: 'Undone.' })).toContain('Undone.')
  })
  it('the store keeps edits per project, adds, removes and caps at 50', () => {
    const { add, remove } = useVisualEditLog.getState()
    add('other', entry(0, 'in another project'))
    for (let i = 0; i < 55; i++) add('p', entry(i, 'e' + i))
    expect(useVisualEditLog.getState().byProject.p).toHaveLength(50)
    expect(useVisualEditLog.getState().byProject.p[0].id).toBe('e5')
    expect(useVisualEditLog.getState().byProject.other).toHaveLength(1)
    remove('p', 'e54')
    expect(useVisualEditLog.getState().byProject.p.find(e => e.id === 'e54')).toBeUndefined()
  })
  it('says how long ago in a few words', () => {
    const now = 1_000_000_000
    expect(ago(now - 10_000, now)).toBe('just now')
    expect(ago(now - 180_000, now)).toBe('3 min ago')
    expect(ago(now - 7_300_000, now)).toBe('2 h ago')
  })
})

describe('the health notes', () => {
  const f = (o: Partial<Finding> & Pick<Finding, 'code' | 'level'>): Finding => o
  it('shows nothing when there is nothing to say', () => {
    expect(renderToStaticMarkup(createElement(HealthNotes, { findings: [], t }))).toBe('')
  })
  it('puts warnings before information, and fills in the numbers', () => {
    const html = renderToStaticMarkup(createElement(HealthNotes, { t, findings: [f({ code: 'contrast-image', level: 'info' }), f({ code: 'contrast-low', level: 'warn', ratio: 2.1, need: 4.5 })] }))
    expect(html.indexOf('2.1:1')).toBeLessThan(html.indexOf('picture or gradient'))
    expect(html).toContain('it needs 4.5:1')
  })
  it('writes each finding in plain words', () => {
    expect(healthText(f({ code: 'target-small', level: 'warn', w: 20, h: 18 }), t)).toBe('Hard to tap: 20×18 px. Aim for at least 24×24.')
    expect(healthText(f({ code: 'personal-field', level: 'info', kind: 'an email address' }), t)).toBe('This field collects an email address. Say why in your privacy policy.')
    expect(healthText(f({ code: 'img-no-alt', level: 'warn' }), t)).toContain('no description')
    expect(healthText(f({ code: 'no-name', level: 'warn' }), t)).toContain('screen reader')
  })
  it('shows at most four notes', () => {
    const many = (['contrast-low', 'target-small', 'img-no-alt', 'no-name', 'personal-field'] as const).map(code => f({ code, level: 'warn' }))
    expect((renderToStaticMarkup(createElement(HealthNotes, { findings: many, t })).match(/⚠/g) ?? []).length).toBe(4)
  })
  it('every string the new parts use exists in all five languages', () => {
    const keys = ['editsBtn', 'editsTitle', 'editsHeading', 'editsUndo', 'editsUndoLast', 'editsUndone', 'editsChangedSince', 'editsGone', 'healthHeading', 'healthContrastLow', 'healthContrastImage', 'healthTargetSmall', 'healthImgNoAlt', 'healthNoName', 'healthPersonal', 'healthChipFail']
    for (const lang of ['en', 'hi', 'kn', 'te', 'ta'] as const) for (const k of keys) expect(EDITOR_PREVIEW_STRINGS[lang][k], `${lang}.${k}`).toBeTruthy()
  })
})
