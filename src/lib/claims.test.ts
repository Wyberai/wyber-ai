import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'

// The claims ledger (docs/claims.json) ties every public claim to what proves it, so a sentence in a post cannot outrun the tests.

interface Evidence { type: 'test' | 'journey' | 'manual'; file?: string; contains?: string; ref?: string; date?: string; note?: string }
interface Claim { id: string; claim: string; status: 'proven-live' | 'proven-fakes' | 'unproven' | 'do-not-claim'; evidence?: Evidence[]; notProven?: string; saySafely?: string; why?: string; mustNotSay?: string[] }
const ledger = JSON.parse(readFileSync('docs/claims.json', 'utf8')) as { surfaces: string[]; claims: Claim[] }
const journeys = readFileSync('docs/journeys.md', 'utf8')
const claims = ledger.claims

describe('the claims ledger', () => {
  it('has unique ids and a plain statement for each', () => {
    expect(new Set(claims.map(c => c.id)).size).toBe(claims.length)
    for (const c of claims) { expect(c.claim.length, c.id).toBeGreaterThan(8); expect(['proven-live', 'proven-fakes', 'unproven', 'do-not-claim'], c.id).toContain(c.status) }
  })
  it('backs every proven claim with evidence of the right kind', () => {
    for (const c of claims.filter(c => c.status === 'proven-fakes' || c.status === 'proven-live')) {
      const e = c.evidence ?? []
      expect(e.length, `${c.id} has no evidence`).toBeGreaterThan(0)
      if (c.status === 'proven-fakes') expect(e.some(x => x.type === 'test'), `${c.id} needs a test`).toBe(true)
      if (c.status === 'proven-live') expect(e.some(x => x.type === 'journey' || x.type === 'manual'), `${c.id} needs a journey or a dated run`).toBe(true)
    }
  })
  it('cites only tests that exist, and text they really contain', () => {
    for (const c of claims) for (const e of c.evidence ?? []) {
      if (e.type !== 'test') continue
      expect(e.file && existsSync(e.file), `${c.id}: ${e.file} is missing`).toBe(true)
      if (e.contains) expect(readFileSync(e.file!, 'utf8').includes(e.contains), `${c.id}: "${e.contains}" is not in ${e.file}`).toBe(true)
    }
  })
  it('cites only journeys that are listed, and dated runs that say what happened', () => {
    for (const c of claims) for (const e of c.evidence ?? []) {
      if (e.type === 'journey') expect(journeys.includes(`| ${e.ref} |`), `${c.id}: journey ${e.ref} is not in docs/journeys.md`).toBe(true)
      if (e.type === 'manual') { expect(e.date, c.id).toMatch(/^\d{4}-\d{2}-\d{2}$/); expect((e.note ?? '').length, c.id).toBeGreaterThan(15) }
    }
  })
  it('says what is not proven for every claim that rests on stand-ins alone', () => {
    for (const c of claims.filter(c => c.status === 'proven-fakes' && !(c.evidence ?? []).some(e => e.type !== 'test')))
      if (/pay|login|github|two-factor|exit|subscri/i.test(c.id)) expect((c.notProven ?? '').length, `${c.id} should say what a real run would add`).toBeGreaterThan(20)
  })
  it('gives a reason for every claim we do not make', () => {
    for (const c of claims.filter(c => c.status === 'do-not-claim')) { expect((c.why ?? '').length, c.id).toBeGreaterThan(10); expect((c.mustNotSay ?? []).length, c.id).toBeGreaterThan(0) }
  })
})

describe('what we actually say in public', () => {
  const surfaces = ledger.surfaces.filter(p => existsSync(p)).map(p => ({ path: p, text: readFileSync(p, 'utf8') }))
  it('has places to check (the press page at least)', () => { expect(surfaces.some(s => s.path.includes('press'))).toBe(true) })
  for (const c of claims) for (const phrase of c.mustNotSay ?? []) {
    it(`never says "${phrase}" (${c.id})`, () => {
      for (const s of surfaces) expect(new RegExp(phrase, 'i').test(s.text), `${s.path} says something the ledger forbids: ${phrase}`).toBe(false)
    })
  }
})
