import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { EXPLAIN, explainFor } from './explain'

const panel = readFileSync('src/components/editor/ConnectorsPanel.tsx', 'utf8')
const ids = [...panel.matchAll(/\{ id: '([a-z0-9-]+)', name: '/g)].map(m => m[1])

describe('connector explanations', () => {
  it('finds the connectors on the panel (so this test cannot pass on an empty list)', () => { expect(ids.length).toBeGreaterThan(40) })
  it('explains every connector on the panel', () => {
    expect(ids.filter(id => !EXPLAIN[id])).toEqual([])
  })
  it('says what it is for and when you need it, briefly, and does not promise outcomes', () => {
    for (const [id, e] of Object.entries(EXPLAIN)) {
      expect(e.for.length, id).toBeGreaterThan(20); expect(e.for.length, id).toBeLessThan(170)
      expect(e.when.length, id).toBeGreaterThan(15); expect(e.when.length, id).toBeLessThan(150)
      expect(`${e.for} ${e.when}`, id).not.toMatch(/guarantee|100%|never fail|unhackable|best|instantly/i)
    }
  })
  it('looks one up, and says nothing for an unknown one', () => {
    expect(explainFor('supabase')?.for).toMatch(/records/)
    expect(explainFor('nope')).toBeNull()
  })
})
