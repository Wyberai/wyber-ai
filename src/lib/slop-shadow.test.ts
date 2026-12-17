import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { logSlopShadow, slopShadowLine, slopShadowOn } from './slop-shadow'

const before = process.env.SLOP_SHADOW
afterEach(() => { if (before === undefined) delete process.env.SLOP_SHADOW; else process.env.SLOP_SHADOW = before })

// The scanner only judges a page with at least 40 words, so both samples carry the same plain paragraph.
const filler = 'We run a small team and we take bookings every day of the week. Customers tell us what they need, we write it down, and we confirm the price before we start so nothing surprises anyone later on in the week.'
const sloppy = `<html><body><h1>Revolutionize your business with seamless, cutting-edge AI-powered tools</h1><p>Lorem ipsum dolor sit amet. John Doe, CEO at Acme.</p><p>Trusted by 10,000+ happy customers. ${filler}</p></body></html>`
const plain = `<html><body><h1>Spoke and Chain bicycle repairs</h1><p>Open Monday to Saturday in Pune. Fixed prices for puncture repair, full service and gear tuning. ${filler}</p></body></html>`

describe('the log-only slop check', () => {
  it('is off unless set to exactly "on", and then writes nothing', () => {
    const lines: string[] = []
    delete process.env.SLOP_SHADOW
    expect(slopShadowOn()).toBe(false)
    logSlopShadow('p1', 'website', sloppy, 'https://x.test', l => lines.push(l))
    process.env.SLOP_SHADOW = 'true'
    logSlopShadow('p1', 'website', sloppy, 'https://x.test', l => lines.push(l))
    expect(lines).toEqual([])
  })
  it('when on, writes one parseable line naming what it found, with short quotes', () => {
    process.env.SLOP_SHADOW = 'on'
    const lines: string[] = []
    logSlopShadow('p1', 'website', sloppy, 'https://x.test', l => lines.push(l))
    expect(lines).toHaveLength(1)
    expect(lines[0].startsWith('[slop-shadow] ')).toBe(true)
    const j = JSON.parse(lines[0].slice('[slop-shadow] '.length))
    expect(j).toMatchObject({ projectId: 'p1', projectType: 'website', scored: true })
    expect(j.issues.length).toBeGreaterThan(0)
    for (const i of j.issues) { expect(['warn', 'fail']).toContain(i.status); for (const f of i.found) expect(f.length).toBeLessThanOrEqual(80) }
    expect(JSON.stringify(j)).not.toContain('<html')
  })
  it('a plain, specific page scores better than a sloppy one', () => {
    const good = slopShadowLine('a', 'website', plain, 'https://x.test')
    const bad = slopShadowLine('b', 'website', sloppy, 'https://x.test')
    expect(good.score).toBeGreaterThan(bad.score)
    expect(good.issues.length).toBeLessThan(bad.issues.length)
    expect(bad.issues.map(i => i.id)).toEqual(expect.arrayContaining(['cliche', 'placeholder']))
  })
  it('says when a page has too little text to judge, instead of reporting a score of zero as if it meant something', () => {
    expect(slopShadowLine('s', 'website', '<html><body>Hi</body></html>', 'https://x.test').scored).toBe(false)
    expect(slopShadowLine('a', 'website', plain, 'https://x.test').scored).toBe(true)
  })
  it('never throws, even when the log itself fails or the page is garbage', () => {
    process.env.SLOP_SHADOW = 'on'
    expect(() => logSlopShadow('p', 'website', '', 'x', () => { throw new Error('log down') })).not.toThrow()
    expect(() => logSlopShadow('p', 'website', '\u0000<<<>>>', '', l => l)).not.toThrow()
  })
  it('is wired into the website publish, after the response and only for websites', () => {
    const r = readFileSync('src/app/api/publish/route.ts', 'utf8')
    expect(r).toContain('logSlopShadow(projectId, project.project_type, snapshot, publishedUrl)')
    const website = r.indexOf("if (project.project_type === 'website') {")
    const call = r.indexOf('logSlopShadow(projectId')
    expect(call).toBeGreaterThan(website)
    expect(r.slice(website, call)).toContain('after(async')
  })
})
