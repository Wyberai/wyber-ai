import { describe, it, expect } from 'vitest'
import { checkHealth, chipContrast, neededContrast, ratioBetween, MIN_TARGET, type HealthInput } from './page-health'

const base: HealthInput = { tag: 'p', text: 'Hello', fg: 'rgb(0, 0, 0)', bg: 'rgb(255, 255, 255)', bgImage: false, fontSize: 16, bold: false, w: 200, h: 24, interactive: false, inline: false, name: '', isImg: false, hasAlt: false }
const codes = (h: Partial<HealthInput>) => checkHealth({ ...base, ...h }).map(f => f.code)

describe('contrast', () => {
  it('knows the ratios: black on white is 21, and floors rather than rounds up', () => {
    expect(ratioBetween('rgb(0, 0, 0)', 'rgb(255, 255, 255)')).toBe(21)
    // #767676 on white is 4.54:1 (passes AA), #777777 is 4.48:1 (fails): the floor keeps 4.48 from showing as 4.5.
    expect(ratioBetween('#767676', '#ffffff')).toBe(4.5)
    expect(ratioBetween('#777777', '#ffffff')).toBe(4.4)
  })
  it('needs 4.5 for normal text and 3 for large text (24 px, or 18.66 px bold)', () => {
    expect(neededContrast(16, false)).toBe(4.5)
    expect(neededContrast(24, false)).toBe(3)
    expect(neededContrast(19, true)).toBe(3)
    expect(neededContrast(19, false)).toBe(4.5)
  })
  it('warns on pale text on white, and stays quiet on readable text', () => {
    expect(codes({ fg: 'rgb(200, 200, 200)' })).toContain('contrast-low')
    expect(codes({ fg: 'rgb(20, 20, 20)' })).not.toContain('contrast-low')
  })
  it('lets large pale text through when it still reaches 3:1', () => {
    // grey 148 on white is about 3.0:1: fine for a 40 px headline, not for body text.
    expect(codes({ fg: 'rgb(140, 140, 140)', fontSize: 40 })).not.toContain('contrast-low')
    expect(codes({ fg: 'rgb(140, 140, 140)', fontSize: 16 })).toContain('contrast-low')
  })
  it('says it cannot check text over a picture or gradient, instead of guessing', () => {
    const f = checkHealth({ ...base, bg: null, bgImage: true })
    expect(f.map(x => x.code)).toEqual(['contrast-image'])
    expect(f[0].level).toBe('info')
  })
  it('does not judge an element with no text, or an unknown background', () => {
    expect(codes({ text: '', fg: 'rgb(255, 255, 255)' })).not.toContain('contrast-low')
    expect(codes({ bg: null, bgImage: false })).toEqual([])
  })
  it('combines a semi-transparent text colour with its background before judging', () => {
    // white at 40% over white is invisible; black at 90% over white is fine.
    expect(codes({ fg: 'rgba(255, 255, 255, 0.4)' })).toContain('contrast-low')
    expect(codes({ fg: 'rgba(0, 0, 0, 0.9)' })).not.toContain('contrast-low')
  })
})

describe('the other checks', () => {
  it('flags a button or link smaller than 24 by 24, but not an inline link or a roomy one', () => {
    expect(MIN_TARGET).toBe(24)
    expect(codes({ tag: 'button', interactive: true, name: 'Go', w: 20, h: 20 })).toContain('target-small')
    expect(codes({ tag: 'button', interactive: true, name: 'Go', w: 120, h: 44 })).not.toContain('target-small')
    expect(codes({ tag: 'a', interactive: true, inline: true, name: 'terms', w: 40, h: 18 })).not.toContain('target-small')
    expect(codes({ tag: 'p', interactive: false, w: 10, h: 10 })).not.toContain('target-small')
  })
  it('flags a picture with no alt attribute, and accepts an empty alt as decorative', () => {
    expect(codes({ tag: 'img', isImg: true, hasAlt: false, text: '' })).toContain('img-no-alt')
    expect(codes({ tag: 'img', isImg: true, hasAlt: true, text: '' })).not.toContain('img-no-alt')
  })
  it('flags a link or button with no name', () => {
    expect(codes({ tag: 'button', interactive: true, name: '', w: 40, h: 40 })).toContain('no-name')
    expect(codes({ tag: 'a', interactive: true, name: 'Menu', w: 40, h: 40 })).not.toContain('no-name')
  })
  it('notes a field that collects personal data, by type or by name', () => {
    expect(checkHealth({ ...base, tag: 'input', text: '', inputType: 'email' })[0]).toMatchObject({ code: 'personal-field', kind: 'an email address', level: 'info' })
    expect(checkHealth({ ...base, tag: 'input', text: '', inputType: 'text', inputName: 'mobile' })[0].kind).toBe('a phone number')
    expect(checkHealth({ ...base, tag: 'input', text: '', inputType: 'text', inputName: 'search' })).toEqual([])
  })
})

describe('colour chips', () => {
  const h = { fg: 'rgb(0, 0, 0)', bg: 'rgb(255, 255, 255)', bgImage: false, fontSize: 16, bold: false, text: 'Hi' }
  it('judges a text chip against the real background, and a background chip against the real text', () => {
    expect(chipContrast('text', '#cccccc', h)).toMatchObject({ passes: false })
    expect(chipContrast('text', '#111111', h)).toMatchObject({ passes: true })
    expect(chipContrast('bg', '#111111', h)).toMatchObject({ passes: false }) // black text on near-black
    expect(chipContrast('bg', '#ffffff', h)).toMatchObject({ passes: true })
  })
  it('has no opinion when it cannot know the other side', () => {
    expect(chipContrast('text', '#cccccc', { ...h, bg: null })).toBeNull()
    expect(chipContrast('text', '#cccccc', { ...h, bgImage: true })).toBeNull()
    expect(chipContrast('text', '#cccccc', { ...h, text: '' })).toBeNull()
  })
})
