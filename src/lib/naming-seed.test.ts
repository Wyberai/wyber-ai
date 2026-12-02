import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { namingNote, OVERUSED_NAMES } from './naming-seed'

describe('brand name seed for a fresh build', () => {
  it('names a starting letter, lists the stock names to avoid, and lets an owner-given name win', () => {
    const note = namingNote(() => 0)
    expect(note).toMatch(/starts with the letter "[A-Z]"/)
    for (const n of OVERUSED_NAMES) expect(note).toContain(n)
    expect(note).toContain('the owner gave always wins')
  })
  it('gives different builds different letters, and never an awkward one', () => {
    const letters = new Set<string>()
    for (let i = 0; i < 200; i++) letters.add(namingNote(() => i / 200).match(/letter "([A-Z])"/)![1])
    expect(letters.size).toBeGreaterThan(15)
    for (const bad of ['Q', 'X', 'Z']) expect(letters.has(bad)).toBe(false)
  })
  it('is the same for the same roll, so a retry of one build is stable', () => {
    expect(namingNote(() => 0.37)).toBe(namingNote(() => 0.37))
  })
  it('is added to the prompt of a first build', () => {
    expect(readFileSync('src/app/api/generate/route.ts', 'utf8')).toContain('namingNote()')
  })
})
