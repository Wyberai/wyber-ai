import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { namingNote, todayNote, OVERUSED_NAMES } from './naming-seed'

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
  it('asks for one name everywhere: header, title and the closing message', () => {
    expect(namingNote(() => 0)).toMatch(/ONE name, spelled the same, in the app header, the page title and your closing message/)
  })
  it('is added to the prompt of a first build, with today’s date', () => {
    const route = readFileSync('src/app/api/generate/route.ts', 'utf8')
    expect(route).toContain('namingNote()')
    expect(route).toContain('todayNote()')
  })
})

describe('today’s date for sample data', () => {
  it('states the date and tells the model to compute sample dates in code', () => {
    const note = todayNote(new Date('2026-12-02T08:00:00Z'))
    expect(note).toContain('Today is 2 December 2026')
    expect(note).toMatch(/new Date\(\)/)
    expect(note).toMatch(/Never type a month or year into sample data/)
  })
  it('follows the clock rather than a fixed date', () => {
    expect(todayNote(new Date('2027-03-09T00:00:00Z'))).toContain('Today is 9 March 2027')
  })
})
