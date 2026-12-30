import { describe, expect, it } from 'vitest'
import { makePack, readPack } from './skill-pack'

const skill = { name: 'Bills', description: '', triggers: 'bill', instructions: 'Use rupees. Key sk_live_' + 'abcdefghijklmnopqrstuvwx1234', enabled: true }

describe('skill file', () => {
  it('blanks keys, and brings skills in switched off without overwriting', () => {
    const file = makePack([skill], ['make it blue'])
    expect(file).not.toContain('abcdefghijklmnopqrstuvwx1234')
    expect(readPack(file, [])!.skills[0]).toMatchObject({ name: 'Bills', enabled: false })
    expect(readPack(file, ['bills'])!.skills).toEqual([])
    expect(readPack(file, [])!.requests).toEqual(['make it blue'])
  })
  it('refuses other files', () => {
    for (const text of ['hello', '{}', '{"wyberSkillPack":1}', 'null']) expect(readPack(text, [])).toBeNull()
  })
})
