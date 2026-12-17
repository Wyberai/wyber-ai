import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { generateWebsite } from '../website-spec/generate'
import { validateCopy } from '../website-spec/copy'
import { DEMOS } from '../website-spec/demo-copy'
import { planWebsite } from '../website-spec/plan'
import type { ModelCall } from '../build-spec/types'
import type { SiteCopy } from '../website-spec/types'
import { checkPlan, planSummary } from './plan-check'
import { checkCopy, codeProblems, copyLines, headlineLines, limitsOf, onlyObjectsToMissingFeature, readLine, writeLine } from './copy-check'

const say = (value: unknown) => ({ text: JSON.stringify(value), inputTokens: 1, outputTokens: 1 })
const down: ModelCall = async () => { throw new Error('checker down') }
const yes = { matches: true, reason: 'fits', betterKind: null }
const no = (betterKind: string | null) => ({ matches: false, reason: 'an event page for a grocer', betterKind })
const inTurn = (...replies: unknown[]): ModelCall & { asked: string[] } => {
  const asked: string[] = []
  const call = (async (_s: string, user: string) => { asked.push(user); return say(replies[Math.min(asked.length, replies.length) - 1]) }) as ModelCall & { asked: string[] }
  call.asked = asked
  return call
}

const kirana = 'create a website for a kirana store with all demo data'
const planAs = (prompt: string) => (kind?: Parameters<typeof planWebsite>[1]['kind']) => planWebsite(prompt, { seed: 's', kind })

describe('plan check', () => {
  it('shows the checker the plan and what was typed, and keeps an approved plan', async () => {
    const call = inTurn(yes)
    const r = await checkPlan(kirana, planAs(kirana), undefined, call)
    expect(r).toMatchObject({ ok: true, kind: undefined, notes: ['plan check: passed'] })
    expect(call.asked[0]).toContain('kirana store')
    expect(call.asked[0]).toContain(planSummary(planAs(kirana)()))
  })

  it('stops a deliberately wrong plan and draws it again as the right kind', async () => {
    const r = await checkPlan(kirana, planAs(kirana), 'event', inTurn(no('shop'), yes))
    expect(r).toMatchObject({ ok: true, kind: 'shop' })
    expect(r.notes[0]).toMatch(/rejected the event plan/)
  })

  it('never uses a plan it rejected: a second rejection, no suggestion, the same plan again, or no second answer', async () => {
    for (const call of [inTurn(no('shop'), no('food')), inTurn(no(null)), inTurn(no('event'))]) {
      expect((await checkPlan(kirana, planAs(kirana), 'event', call)).ok).toBe(false)
    }
    let n = 0
    const secondCheckDown: ModelCall = async () => { if (n++ === 0) return say(no('shop')); throw new Error('down') }
    expect((await checkPlan(kirana, planAs(kirana), 'event', secondCheckDown)).ok).toBe(false)
  })

  it('checks an online store too, telling the checker that orders go by enquiry', async () => {
    const prompt = 'online store selling handmade candles with cart and checkout'
    const call = inTurn(yes)
    expect(await checkPlan(prompt, planAs(prompt), 'store', call)).toMatchObject({ ok: true, kind: 'store', notes: ['plan check: passed'] })
    expect(call.asked[0]).toContain('visitors order by sending an enquiry')
  })

  it('lets the build go ahead when the check cannot run at all', async () => {
    const r = await checkPlan(kirana, planAs(kirana), 'shop', down)
    expect(r).toMatchObject({ ok: true, kind: 'shop' })
    expect(r.notes[0]).toMatch(/could not run/)
  })
})

const demo = DEMOS[0]
const spec = planWebsite(demo.prompt, { seed: demo.seed, facts: demo.facts })
const good = (): SiteCopy => structuredClone(demo.copy)
const withSub = (extra: string) => writeLine(good(), 'hero.sub', `Check-ups, braces and root canals from a family clinic. ${extra}`)
const nothingUnrelated: ModelCall = async () => say({ unrelated: [] })

describe('copy check', () => {
  it('finds nothing wrong with the copy written to the rules', () => {
    for (const d of DEMOS) expect(codeProblems(planWebsite(d.prompt, { seed: d.seed, facts: d.facts }), d.copy, d.prompt), d.key).toEqual([])
  })

  it.each([
    ['a price', 'A check-up costs ₹499 here.'],
    ['a phone number', 'Call us on +91 98765 43210 today.'],
    ['an email address', 'Write to hello@smileclinic.in for a time.'],
    ['a year', 'Caring for families since 1998.'],
    ['a length of time', 'Our dentist has 7 years of practice.'],
    ['a web address', 'See www.smileclinic.in for more.'],
  ])('catches %s the owner never gave', (_what, sentence) => {
    expect(codeProblems(spec, withSub(sentence), demo.prompt).filter(p => p.kind === 'fact')).toHaveLength(1)
  })

  it('accepts the same facts when the owner gave them', () => {
    expect(codeProblems(spec, withSub('A check-up costs ₹499 here.'), demo.prompt + '. A check-up is Rs 499')).toEqual([])
    expect(codeProblems(spec, withSub('Call us on +91 98765 43210 today.'), demo.prompt + ' phone 9876543210 is wrong, ours is +91 98765 43210')).toEqual([])
  })

  it('allows sample prices only when asked for and labelled as sample', () => {
    const priced = withSub('Sample price: a check-up at ₹499.')
    expect(codeProblems(spec, priced, demo.prompt + ' with demo data')).toEqual([])
    expect(codeProblems(spec, priced, demo.prompt)).toHaveLength(1)
    expect(codeProblems(spec, withSub('A check-up at ₹499.'), demo.prompt + ' with demo data')).toHaveLength(1)
  })

  it('catches sloppy copy', () => {
    const sloppy = withSub('A seamless, cutting-edge experience 🚀 trusted by over 500 customers.')
    expect(codeProblems(spec, sloppy, demo.prompt).map(p => p.found)).toEqual(expect.arrayContaining(['seamless', 'cutting-edge', '🚀']))
  })

  it('does not let a store without checkout offer online buying, but lets it say there is none', () => {
    const store = planWebsite('online store selling handmade candles', { seed: 's', kind: 'store' })
    const found = (line: string) => codeProblems(store, { brand: 'Candles', seo: { title: 't', description: 'd' }, hero: { headline: 'h', sub: line, cta: 'c', secondary: 's', imageAlt: 'a' }, sections: {} }, 'online store selling handmade candles').filter(p => p.message.startsWith('online buying'))
    expect(found('Pick a candle and buy now.')).toHaveLength(1)
    expect(found('Add to cart in two taps.')).toHaveLength(1)
    expect(found('You cannot pay online here yet. Send an enquiry.')).toEqual([])
    expect(codeProblems(spec, withSub('Pay online in advance.'), demo.prompt)).toEqual([])
  })

  it('tells the relevance check and the rewriter what the site cannot do, so honest wording is not called off-topic', async () => {
    const prompt = 'online store selling handmade candles with cart and checkout'
    const store = planWebsite(prompt, { seed: 's', kind: 'store' })
    expect(limitsOf(store)).toContain('visitors order by sending an enquiry')
    expect(limitsOf(spec)).toBe('')
    const systems: string[] = []
    const review: ModelCall = async system => { systems.push(system); return say({ unrelated: [] }) }
    await checkCopy(store, { brand: 'Candles', seo: { title: 't', description: 'd' }, hero: { headline: 'Seamless candles', sub: 's', cta: 'c', secondary: 's', imageAlt: 'a' }, sections: {} }, prompt, { write: async system => { systems.push(system); return say({ fixes: {} }) }, review })
    expect(systems).toHaveLength(2)
    for (const system of systems) expect(system).toContain('does NOT have: online checkout')
  })

  it('drops an objection to honest enquiry wording, and no other objection', async () => {
    const prompt = 'online store selling handmade candles with cart and checkout'
    const store = planWebsite(prompt, { seed: 's', kind: 'store' })
    const why = "says 'Send an Order Enquiry' not online checkout, but the owner asked for a cart and checkout"
    expect(onlyObjectsToMissingFeature(store, 'Handmade candles | Send an Order Enquiry', why)).toBe(true)
    expect(onlyObjectsToMissingFeature(store, 'Reserve your conference seat', why)).toBe(false)
    expect(onlyObjectsToMissingFeature(store, 'Send an enquiry about our law services', 'a law firm, not a candle shop')).toBe(false)
    expect(onlyObjectsToMissingFeature(spec, 'Send an enquiry', why)).toBe(false)
    const copy: SiteCopy = { brand: 'Candles', seo: { title: 'Candles | Send an order enquiry', description: 'd' }, hero: { headline: 'h', sub: 's', cta: 'c', secondary: 's', imageAlt: 'a' }, sections: {} }
    const r = await checkCopy(store, copy, prompt, { write: down, review: async () => say({ unrelated: [{ path: 'seo.title', why }] }) })
    expect(r).toMatchObject({ ok: true, notes: ['copy check: passed'] })
  })

  it('does not read image descriptions as page copy', () => {
    expect(copyLines(good()).some(l => /image(Brief|Alt)/.test(l.path))).toBe(false)
    expect(headlineLines(good()).map(l => l.path)).toEqual(expect.arrayContaining(['brand', 'seo.title', 'hero.headline']))
  })

  it('changes only lines that exist', () => {
    expect(writeLine(good(), 'sections.nothing.title', 'x')).toEqual(good())
    expect(writeLine(good(), '__proto__.polluted', 'x')).toEqual(good())
    expect(readLine(good(), 'hero.headline')).toBe(demo.copy.hero.headline)
  })

  it('rewrites only the failing line, checks it again, and only then calls it fixed', async () => {
    const fixedSub = demo.copy.hero.sub
    const write = inTurn({ fixes: { 'hero.sub': fixedSub, 'hero.headline': 'Something nobody asked to change at all' } })
    const r = await checkCopy(spec, withSub('A seamless visit every time you come in.'), demo.prompt, { write, review: nothingUnrelated })
    expect(r.ok && r.copy.hero.sub).toBe(fixedSub)
    expect(r.ok && r.copy.hero.headline).toBe(demo.copy.hero.headline)
    expect(r.notes).toContain('copy check: fixed 1 of 1 lines (hero.sub)')
    expect(write.asked).toHaveLength(1)
  })

  it('does not claim a fix when the rewrite did not fix it', async () => {
    const stubborn = withSub('A seamless visit every time you come in.')
    const r = await checkCopy(spec, stubborn, demo.prompt, { write: inTurn({ fixes: { 'hero.sub': stubborn.hero.sub } }), review: nothingUnrelated })
    expect(r.notes.some(n => n.startsWith('copy check: fixed'))).toBe(false)
    expect(r.notes.join(' ')).toMatch(/still contains filler/)
  })

  it('removes the sentence carrying a made-up fact when the rewrite fails', async () => {
    const r = await checkCopy(spec, withSub('Caring for families since 1998.'), demo.prompt, { write: down, review: nothingUnrelated })
    expect(r.ok && r.copy.hero.sub).toBe('Check-ups, braces and root canals from a family clinic.')
    expect(r.ok && validateCopy(spec, r.copy)).toEqual([])
  })

  it('does not use the planned build when a made-up fact cannot be removed', async () => {
    const only = writeLine(good(), 'hero.headline', 'Dental care since 1998 for every family')
    const r = await checkCopy(spec, only, demo.prompt, { write: down, review: nothingUnrelated })
    expect(r.ok).toBe(false)
  })

  it('rejects a line about something else unless the rewrite passes the second look', async () => {
    const wrong = writeLine(good(), 'hero.headline', 'Register now and reserve your conference seat')
    const flagged = { unrelated: [{ path: 'hero.headline', why: 'an event, not a clinic' }] }
    const write = inTurn({ fixes: { 'hero.headline': demo.copy.hero.headline } })
    const fixed = await checkCopy(spec, wrong, demo.prompt, { write, review: inTurn(flagged, { unrelated: [] }) })
    expect(fixed.ok && fixed.copy.hero.headline).toBe(demo.copy.hero.headline)
    expect((await checkCopy(spec, wrong, demo.prompt, { write, review: inTurn(flagged) })).ok).toBe(false)
    expect((await checkCopy(spec, wrong, demo.prompt, { write: down, review: inTurn(flagged, 'not json at all') })).ok).toBe(false)
  })

  it('keeps clean copy as it is, and says when relevance could not be checked', async () => {
    const write = inTurn({ fixes: {} })
    const r = await checkCopy(spec, good(), demo.prompt, { write, review: down })
    expect(r.ok && r.copy).toEqual(good())
    expect(r.notes).toEqual(['copy check: relevance could not be checked', 'copy check: passed'])
    expect(write.asked).toHaveLength(0)
  })
})

describe('the checks inside a website build', () => {
  const writer = (copy: SiteCopy): ModelCall => async system => (system.startsWith('You write the words') ? say(copy) : say({}))

  it('does not write anything for a rejected plan', async () => {
    const systems: string[] = []
    const r = await generateWebsite({ prompt: demo.prompt, seed: demo.seed, facts: demo.facts }, {
      writeCopy: async s => { systems.push(s); return say(good()) },
      checks: { review: async () => say(no(null)) },
    })
    expect(r).toMatchObject({ ok: false, reason: expect.stringContaining('plan check: rejected') })
    expect(systems).toEqual([])
  })

  it('builds when both checks pass, and without the checks asks no second model', async () => {
    const review: ModelCall = async system => say(system.startsWith('You check the plan') ? yes : { unrelated: [] })
    const checked = await generateWebsite({ prompt: demo.prompt, seed: demo.seed, facts: demo.facts }, { writeCopy: writer(good()), checks: { review } })
    expect(checked.ok, checked.ok ? '' : checked.reason).toBe(true)
    expect(checked.ok && checked.notes).toEqual(expect.arrayContaining(['plan check: passed', 'copy check: passed']))
    const unchecked = await generateWebsite({ prompt: demo.prompt, seed: demo.seed, facts: demo.facts }, { writeCopy: writer(good()) })
    expect(unchecked.ok && unchecked.notes.some(n => /check/.test(n))).toBe(false)
  })

  it('is off unless BUILD_CHECKS is on', () => {
    const route = readFileSync('src/app/api/generate/route.ts', 'utf8')
    expect(route).toContain("const buildChecks = process.env.BUILD_CHECKS === 'on'")
    expect(route).toContain('checks: buildChecks,')
  })
})
