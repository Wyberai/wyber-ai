import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { CUSTOM_DOMAIN_LIMIT, DATABASE_CREATE_CREDITS, DATABASE_LIMIT, DEFAULT_DATABASE_CAP, EXTRA_LIVE_SITE_CREDITS, LIVE_SITE_LIMIT, databaseCap, databaseDecision, domainDecision, liveSiteDecision, liveSiteMessage, planOf } from './plan-limits'
import { PLAN_FACTS } from './plans'

const base = { plan: 'free', live: 0, alreadyLive: false, exempt: false, confirmed: false, balance: 1000 }

describe('the approved limits', () => {
  it('match the approved table, and every plan has all three', () => {
    expect(LIVE_SITE_LIMIT).toMatchObject({ free: 1, spark: 3, starter: 5, builder: 15, pro: 50 })
    expect(CUSTOM_DOMAIN_LIMIT).toMatchObject({ free: 0, spark: 1, starter: 2, builder: 5, pro: 20 })
    expect(DATABASE_LIMIT).toMatchObject({ free: 1, spark: 1, starter: 1, builder: 2, pro: 3 })
    expect(EXTRA_LIVE_SITE_CREDITS).toBe(40)
    expect(DATABASE_CREATE_CREDITS).toBe(0) // free for 2 years
    for (const id of Object.keys(PLAN_FACTS)) {
      expect(LIVE_SITE_LIMIT).toHaveProperty(id); expect(CUSTOM_DOMAIN_LIMIT).toHaveProperty(id); expect(DATABASE_LIMIT).toHaveProperty(id)
    }
  })
  it('never get smaller on a bigger plan', () => {
    const order = ['free', 'spark', 'starter', 'builder', 'pro', 'growth', 'scale'] as const
    for (const t of [LIVE_SITE_LIMIT, CUSTOM_DOMAIN_LIMIT, DATABASE_LIMIT]) for (let i = 1; i < order.length; i++) expect(t[order[i]]).toBeGreaterThanOrEqual(t[order[i - 1]])
  })
  it('an unknown or missing plan counts as free', () => {
    for (const bad of [undefined, null, '', 'business', 'toString', 7]) expect(planOf(bad)).toBe('free')
    expect(planOf('builder')).toBe('builder')
  })
})

describe('putting a site live', () => {
  it('is free below the limit and for updates to a site already live', () => {
    expect(liveSiteDecision({ ...base, live: 0 }).action).toBe('allow')
    expect(liveSiteDecision({ ...base, live: 5, alreadyLive: true }).action).toBe('allow')
  })
  it('at the limit it asks first, naming the price, and charges nothing until the person agrees', () => {
    expect(liveSiteDecision({ ...base, live: 1 })).toEqual({ action: 'ask', limit: 1, live: 1, credits: 40 })
    expect(liveSiteDecision({ ...base, live: 1, confirmed: true })).toEqual({ action: 'charge', credits: 40 })
  })
  it('agreeing without enough credits is refused, not charged', () => {
    expect(liveSiteDecision({ ...base, live: 1, confirmed: true, balance: 39 }).action).toBe('insufficient')
    expect(liveSiteDecision({ ...base, live: 1, confirmed: true, balance: 40 }).action).toBe('charge')
  })
  it('admins, internal tools and demos are never limited', () => {
    expect(liveSiteDecision({ ...base, live: 99, exempt: true }).action).toBe('allow')
  })
  it('a bigger plan has more room', () => {
    expect(liveSiteDecision({ ...base, plan: 'starter', live: 4 }).action).toBe('allow')
    expect(liveSiteDecision({ ...base, plan: 'starter', live: 5 }).action).toBe('ask')
  })
  it('says the price and that updates are free', () => {
    expect(liveSiteMessage(1)).toMatch(/1 live site/)
    expect(liveSiteMessage(5)).toMatch(/5 live sites/)
    expect(liveSiteMessage(1)).toMatch(/40 credits, once/)
    expect(liveSiteMessage(1)).toMatch(/Updating a site that is already live is always free/)
  })
})

describe('custom domains', () => {
  it('free has none, others up to their limit', () => {
    expect(domainDecision({ plan: 'free', used: 0, exempt: false, alreadyOnThisProject: false })).toEqual({ action: 'deny', limit: 0, used: 0 })
    expect(domainDecision({ plan: 'spark', used: 0, exempt: false, alreadyOnThisProject: false }).action).toBe('allow')
    expect(domainDecision({ plan: 'spark', used: 1, exempt: false, alreadyOnThisProject: false }).action).toBe('deny')
  })
  it('a domain bought through WyberAi, an admin, or one already on the project is allowed', () => {
    expect(domainDecision({ plan: 'free', used: 9, exempt: true, alreadyOnThisProject: false }).action).toBe('allow')
    expect(domainDecision({ plan: 'spark', used: 1, exempt: false, alreadyOnThisProject: true }).action).toBe('allow')
  })
})

describe('WyberCloud databases (free for 2 years, but each one is a billed server)', () => {
  const ok = { totalActive: 0, cap: 8, exempt: false }
  it('every plan has at least one, and creating one costs nothing', () => {
    for (const plan of ['free', 'spark', 'starter', 'builder', 'pro']) expect(databaseDecision({ plan, used: 0, ...ok })).toEqual({ action: 'allow', credits: 0 })
  })
  it('a plan’s own number is a hard limit', () => {
    expect(databaseDecision({ plan: 'free', used: 1, ...ok }).action).toBe('deny')
    expect(databaseDecision({ plan: 'builder', used: 1, ...ok }).action).toBe('allow')
    expect(databaseDecision({ plan: 'builder', used: 2, ...ok }).action).toBe('deny')
  })
  it('once the shared cap is reached nobody gets another, whatever their plan', () => {
    expect(databaseDecision({ plan: 'pro', used: 0, totalActive: 8, cap: 8, exempt: false })).toEqual({ action: 'full', cap: 8 })
    expect(databaseDecision({ plan: 'pro', used: 0, totalActive: 7, cap: 8, exempt: false }).action).toBe('allow')
  })
  it('the cap can be raised or set to zero with WYBERCLOUD_MAX_DATABASES, and nonsense means the default', () => {
    expect(databaseCap(undefined)).toBe(DEFAULT_DATABASE_CAP)
    expect(databaseCap('')).toBe(DEFAULT_DATABASE_CAP)
    expect(databaseCap('20')).toBe(20)
    expect(databaseCap('0')).toBe(0)
    for (const bad of ['abc', '-3', '2.5', 'NaN']) expect(databaseCap(bad)).toBe(DEFAULT_DATABASE_CAP)
    expect(DEFAULT_DATABASE_CAP).toBe(8)
  })
  it('an admin acting for a customer is never limited', () => {
    expect(databaseDecision({ plan: 'free', used: 5, totalActive: 99, cap: 8, exempt: true })).toEqual({ action: 'allow', credits: 0 })
  })
})

describe('the routes use these rules', () => {
  const read = (p: string) => readFileSync(p, 'utf8')
  it('publish checks the live-site limit for new sites only, exempting only admins and demos (not internal tools)', () => {
    const r = read('src/app/api/publish/route.ts')
    expect(r).toContain('liveSiteDecision(')
    expect(r).toContain('alreadyLive: !!project.published_url')
    expect(r).toContain('exempt: isAdminEmail(user.email) || !!project.is_demo')
    expect(r).not.toMatch(/exempt: [^\n]*isInternalCall/)
  })
  it('the extra site is charged only after it has gone live, and the record of the charge is waited for', () => {
    const r = read('src/app/api/publish/route.ts')
    expect(r.indexOf("rpc('deduct_credits'")).toBeGreaterThan(r.indexOf("published_url: publishedUrl"))
    expect(r).toContain("await admin.from('credit_usage').insert({")
    expect(r).not.toMatch(/credit_usage'\)\.insert\([\s\S]*?\)\.then\(\(\) => \{\}/)
    expect(read('src/app/api/cloud/create-database/route.ts')).toContain("await admin.from('credit_usage').insert({")
  })
  it('demo sites are not counted against a person’s live-site limit', () => {
    expect(read('src/app/api/publish/route.ts')).toContain(".or('is_demo.is.null,is_demo.eq.false')")
  })
  it('custom domains and database creation use their rules, and the old "free during testing" gate is gone', () => {
    expect(read('src/app/api/custom-domain/route.ts')).toContain('domainDecision(')
    const d = read('src/app/api/cloud/create-database/route.ts')
    expect(d).toContain('databaseDecision(')
    expect(d).not.toContain('TEMPORARY: Free databases during testing phase')
    expect(d).toContain('DATABASES_FULL_MESSAGE')
    expect(d).toContain('staleBefore')
  })
})
