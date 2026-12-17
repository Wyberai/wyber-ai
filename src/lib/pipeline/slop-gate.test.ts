import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { fixCheap, slopGate, slopGateEnabled, slotsOf, tellsIn } from './slop-gate'
import { DEMOS } from '../website-spec/demo-copy'

const before = process.env.SLOP_GATE
afterEach(() => { if (before === undefined) delete process.env.SLOP_GATE; else process.env.SLOP_GATE = before })

describe('what counts as a tell', () => {
  it('names the habit, for each one', () => {
    const ids = (t: string) => tellsIn(t).map(x => x.id)
    expect(ids('We help you streamline your workflow — fast.')).toEqual(expect.arrayContaining(['dash', 'cliche']))
    expect(ids('Book a visit today!')).toContain('bang')
    expect(ids('Trusted by over 2,000 happy customers')).toContain('proof')
    expect(ids('Award-winning care')).toContain('proof')
    expect(ids('Lorem ipsum dolor sit amet')).toContain('placeholder')
    expect(ids('It is not just a clinic, it is a family')).toContain('contrast')
    expect(ids('We are passionate about smiles for everyone here')).toContain('filler')
    expect(ids('A friendly place \u{1F9B7} for teeth')).toContain('emoji')
  })
  it('leaves honest plain sentences alone', () => {
    for (const ok of [
      'We look after children, parents and grandparents. If you are nervous, you are welcome here.',
      'Open Monday to Saturday, 9am to 7pm. Call before you come if you can.',
      'A routine look at your teeth and gums, a clean, and advice you can follow at home.',
    ]) expect(tellsIn(ok), ok).toEqual([])
  })
  it('the real dental demo copy passes, so the gate does not fight good copy', () => {
    const slots = slotsOf(DEMOS.find(d => d.key === 'dental')!.copy)
    expect(slots.length).toBeGreaterThan(10)
    expect(slots.filter(s => tellsIn(s.text).length).map(s => s.text)).toEqual([])
  })
})

describe('the cheap fixes', () => {
  it('turn dashes and bangs into plain punctuation and never change words', () => {
    expect(fixCheap('Fast care — every day!')).toBe('Fast care, every day.')
    expect(fixCheap('Call us!!! Today')).toBe('Call us. Today')
    expect(fixCheap('Plain text stays.')).toBe('Plain text stays.')
  })
})

describe('the gate', () => {
  const dirty = { hero: { headline: 'Seamless dental care for your family', sub: 'Care that is not just a check-up — it is a relationship with your dentist!' }, sections: { a: { title: 'What we do', items: [{ title: 'Check-ups', text: 'A routine look at your teeth and a clean, with advice.' }] } } }
  const reply = (rewrites: Record<string, string>) => async () => ({ text: JSON.stringify({ rewrites }), inputTokens: 5, outputTokens: 5 })

  it('is off unless exactly "on"', () => {
    delete process.env.SLOP_GATE
    expect(slopGateEnabled()).toBe(false)
    process.env.SLOP_GATE = 'true'
    expect(slopGateEnabled()).toBe(false)
  })
  it('fixes what code can fix, sends only what is left, and keeps a clean rewrite', async () => {
    let asked = ''
    const call = async (_s: string, u: string) => { asked = u; return { text: JSON.stringify({ rewrites: { 'hero.headline': 'Dental care for your whole family', 'hero.sub': 'We look after your teeth and explain every step before we start.' } }), inputTokens: 1, outputTokens: 1 } }
    const { value, report } = await slopGate(dirty, { call, brief: 'family dental clinic in Pune' })
    expect(value.hero.headline).toBe('Dental care for your whole family')
    expect(value.hero.sub).toBe('We look after your teeth and explain every step before we start.')
    expect(report.rewritten).toBe(2)
    expect(report.remaining).toEqual([])
    expect(report.notes.join()).toContain('2 rewritten')
    // The strings that were already clean are not sent.
    expect(asked).not.toContain('A routine look at your teeth')
    expect(asked).toContain('family dental clinic in Pune')
  })
  it('rejects a rewrite that is still dirty or the wrong size, and reports what remains instead of hiding it', async () => {
    const { value, report } = await slopGate(dirty, { call: reply({ 'hero.headline': 'Cutting-edge dental care for your family', 'hero.sub': 'Hi.' }), brief: 'x' })
    expect(value.hero.headline).toBe('Seamless dental care for your family')
    expect(report.remaining.map(r => r.path)).toContain('hero.headline')
    expect(report.rewritten).toBe(0)
  })
  it('does not change the original object, and works without a model by fixing only what code can', async () => {
    const copy = JSON.parse(JSON.stringify(dirty))
    const { value, report } = await slopGate(copy, { brief: 'x' })
    expect(copy).toEqual(dirty)
    expect(value.hero.sub).not.toContain('—')
    expect(value.hero.sub).not.toContain('!')
    expect(report.fixedCheap).toBeGreaterThan(0)
    expect(report.remaining.some(r => r.path === 'hero.headline')).toBe(true)
  })
  it('a model that fails is not fatal', async () => {
    const { report } = await slopGate(dirty, { call: async () => { throw new Error('down') }, brief: 'x' })
    expect(report.notes.join()).toContain('could not be used')
  })
  it('only prose is read: ids, addresses and image briefs are left alone, and an allow list narrows it', () => {
    const slots = slotsOf({ id: 'streamline your workflow today', imageBrief: 'A seamless unlock the power scene of a room', tagline: 'Streamline your day with us', entities: [{ blurb: 'Where the unlock the power happens here', fields: ['Seamless entry field'] }] }, p => p[0] === 'tagline' || (p[0] === 'entities' && p[2] === 'blurb'))
    expect(slots.map(s => s.path.join('.'))).toEqual(['tagline', 'entities.0.blurb'])
  })
})

describe('the four builders run it', () => {
  it('each generate file calls the gate behind the switch', () => {
    for (const f of ['website-spec', 'app-spec', 'saas-spec', 'mobile-spec']) {
      const src = readFileSync(`src/lib/${f}/generate.ts`, 'utf8')
      expect(src, f).toContain('slopGateEnabled()')
      expect(src, f).toContain('await slopGate(')
    }
  })
})
