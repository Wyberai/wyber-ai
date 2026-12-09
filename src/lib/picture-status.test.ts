import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { missingPictures, pictureNote, MAKING_PICTURES_LABEL } from './picture-status'

describe('picture status', () => {
  it('counts the pictures that came back without an address', () => {
    expect(missingPictures(['a', 'b', 'c'], { a: 'https://x/a.png', c: '' })).toBe(2)
    expect(missingPictures(['a'], {})).toBe(1)
    expect(missingPictures(['a'], null)).toBe(1)
    expect(missingPictures([], {})).toBe(0)
  })
  it('says nothing when every picture is real or there were none', () => {
    expect(pictureNote(3, 0)).toBeNull()
    expect(pictureNote(0, 0)).toBeNull()
  })
  it('says what happened in plain words, by reason', () => {
    expect(pictureNote(4, 4, 'not-configured')).toMatch(/not switched on/)
    expect(pictureNote(4, 4, 'busy')).toMatch(/Too many picture requests/)
    expect(pictureNote(4, 4)).toMatch(/could not be made just now/)
    expect(pictureNote(5, 2)).toMatch(/^2 of 5 pictures could not be made/)
  })
  it('has a progress label', () => {
    expect(MAKING_PICTURES_LABEL).toBe('Making your pictures')
  })
  it('the image endpoint says why it returned nothing, and the preview uses these words', () => {
    const route = readFileSync('src/app/api/images/resolve-directives/route.ts', 'utf8')
    expect(route).toContain("reason: 'not-configured'")
    expect(readFileSync('src/components/editor/PreviewPanel.tsx', 'utf8')).toContain('pictureNote(')
  })
})
