import { describe, it, expect } from 'vitest'
import { scoreOf, fixFor, headline } from './score'
import type { Step, BenchReport } from './bench'

const step = (id: string, status: Step['status'], over: Partial<Step> = {}): Step => ({ id, title: id, status, detail: '', ...over })
const report = (steps: Step[], verdict: BenchReport['verdict']) => ({ steps, verdict, summary: { passed: steps.filter(s => s.status === 'pass').length, failed: steps.filter(s => s.status === 'fail').length, warnings: steps.filter(s => s.status === 'warn').length, skipped: steps.filter(s => s.status === 'skip').length } })

describe('the score', () => {
  it('is 100 when everything passed, and counts only what ran', () => {
    expect(scoreOf(report([step('a', 'pass', { critical: true }), step('b', 'pass'), step('c', 'skip')], 'ready'))).toBe(100)
    expect(scoreOf(report([step('c', 'skip')], 'ready'))).toBe(0)
  })
  it('weighs a critical step three times and a warning half', () => {
    const r = report([step('a', 'fail', { critical: true }), step('b', 'pass'), step('c', 'warn')], 'not-ready')
    // earned 0 + 1 + 0.5 over 3 + 1 + 1
    expect(scoreOf(r)).toBe(30)
  })
  it('never calls a site that an assistant cannot use better than 49, or one with things to fix better than 89', () => {
    const many = [...Array.from({ length: 10 }, (_, i) => step('p' + i, 'pass')), step('x', 'fail', { critical: true })]
    expect(scoreOf(report(many, 'not-ready'))).toBeLessThanOrEqual(49)
    const warn = [...Array.from({ length: 30 }, (_, i) => step('p' + i, 'pass')), step('w', 'warn')]
    expect(scoreOf(report(warn, 'needs-work'))).toBe(89)
  })
})

describe('what to do next', () => {
  it('has nothing to say about a step that passed or was skipped', () => {
    expect(fixFor(step('a', 'pass'))).toBeNull()
    expect(fixFor(step('a', 'skip'))).toBeNull()
  })
  it('sends an owner who has not chosen where requests go to that screen, including when they switched it off after publishing', () => {
    expect(fixFor(step('owner-reachable', 'fail'))).toMatchObject({ kind: 'setup-destination' })
    expect(fixFor(step('sample-requests-accepted', 'fail', { detail: 'book: not_connected (Test only...)' }))).toMatchObject({ kind: 'setup-destination' })
  })
  it('says to publish again for an old site, and never publishes by itself', () => {
    const f = fixFor(step('actions-found', 'fail'))
    expect(f).toMatchObject({ kind: 'publish', label: 'Publish again' })
  })
  it('asks the builder for a missing form and for missing details, and never lets it invent them', () => {
    expect(fixFor(step('actions-listed', 'warn'))).toMatchObject({ kind: 'chat', label: 'Add a contact form' })
    const f = fixFor(step('facts-found', 'warn', { detail: 'Not found on the page: phone, address, opening hours.' }))
    expect(f).toMatchObject({ kind: 'chat' })
    expect((f as { prompt: string }).prompt).toContain('phone, address, opening hours')
    expect((f as { prompt: string }).prompt).toMatch(/Never invent/)
    expect((fixFor(step('facts-found', 'warn', { detail: 'The structured data gives the phone 1.' })) as { prompt: string }).prompt).toMatch(/Never invent/)
  })
  it('has an honest answer for a page that turns assistants away: only the owner can change that', () => {
    expect(fixFor(step('page-readable', 'fail'))).toMatchObject({ kind: 'none' })
  })
  it('always has something for an unknown failing step', () => {
    expect(fixFor(step('something-new', 'warn'))).toMatchObject({ kind: 'publish' })
  })
})

describe('the headline', () => {
  it('says what the verdict means in plain words', () => {
    expect(headline(report([], 'ready'))).toMatch(/can find your site/)
    expect(headline(report([step('a', 'warn'), step('b', 'fail')], 'needs-work'))).toBe('It works. 2 things to improve.')
    expect(headline(report([step('a', 'warn')], 'needs-work'))).toBe('It works. 1 thing to improve.')
    expect(headline(report([], 'not-ready'))).toMatch(/cannot use your site/)
  })
})
