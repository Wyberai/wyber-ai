import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { PLAN_FACTS } from './plans'
import { buildCosts } from './pricing-facts'

// Build prices doubled on 18 Nov 2026 while the free credits stayed at 30. Public copy must never again say a build costs 30 credits
// or that the free credits cover one, and the homepage demo must show the live price.
const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => {
  const p = path.join(d, e.name)
  return e.isDirectory() ? (e.name === 'node_modules' ? [] : walk(p)) : /\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : []
})

describe('public copy about what a build costs', () => {
  it('the free credits are smaller than a small build, so nothing may say they cover one', () => {
    expect(PLAN_FACTS.free.credits).toBeLessThan(buildCosts().small)
  })
  it('no page says a build costs 30 credits or that the free credits cover the first build', () => {
    const bad = /covered by the 30 free|free signup credits cover|small (app )?build costs 30|builds? cost 30 credits|first build is (free|covered)/i
    const hits = walk('src').filter(f => bad.test(fs.readFileSync(f, 'utf8')))
    expect(hits).toEqual([])
  })
  it('the homepage demo takes its price from the price sheet', () => {
    const t = fs.readFileSync('src/components/signal/Theatre.tsx', 'utf8')
    expect(t).toContain('buildCosts().small')
    expect(t).not.toMatch(/const COST = \d/)
  })
})
