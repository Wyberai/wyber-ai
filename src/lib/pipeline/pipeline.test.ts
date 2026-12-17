import { describe, it, expect, afterEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { BUILD_BUDGET_MS, pipelineV2, runStage, type StageTrace } from './stage'
import { DEMOS } from '../website-spec/demo-copy'
import { planWebsite, renderWebsite } from '../website-spec'
import { DEMO_APPS } from '../app-spec/demo-models'
import { planApp, renderApp } from '../app-spec'
import { MOBILE_DEMOS } from '../mobile-spec/demo'
import { planMobile, renderMobileApp } from '../mobile-spec'
import { buildLaunchPack, summaryFromApp, summaryFromWebsite } from '../launch-pack'
import { scoreProject, scoreDoc, SCORE_TARGET, WEIGHTS } from '../launch-pack/score'

const before = process.env.PIPELINE_V2
afterEach(() => { if (before === undefined) delete process.env.PIPELINE_V2; else process.env.PIPELINE_V2 = before; vi.useRealTimers() })

describe('the stage runner', () => {
  it('is off unless exactly "on", and then it runs once with the old limit, as before', async () => {
    delete process.env.PIPELINE_V2
    expect(pipelineV2()).toBe(false)
    let runs = 0
    const r = await runStage('x', async () => { runs++; return { ok: false } }, { legacyTimeoutMs: 1000, isOk: x => x.ok })
    expect(r.ok).toBe(false)
    expect(runs).toBe(1)
    await expect(runStage('slow', () => new Promise(() => {}), { legacyTimeoutMs: 20 })).rejects.toThrow('slow exceeded 20ms')
    process.env.PIPELINE_V2 = 'true'
    expect(pipelineV2()).toBe(false)
  })
  it('on, a result that is not ok gets one more try, and the better result wins', async () => {
    process.env.PIPELINE_V2 = 'on'
    const traces: StageTrace[] = []
    let n = 0
    const r = await runStage('site', async () => ({ ok: ++n === 2, n }), { legacyTimeoutMs: 1, isOk: x => x.ok, onTrace: t => traces.push(t), whyNot: () => 'bad copy' })
    expect(r).toEqual({ ok: true, n: 2 })
    expect(traces.map(t => [t.attempt, t.ok])).toEqual([[1, false], [2, true]])
    expect(traces[0].why).toBe('bad copy')
  })
  it('on, a thrown error is retried once, and a second failure throws the real error', async () => {
    process.env.PIPELINE_V2 = 'on'
    let n = 0
    expect((await runStage('a', async () => { if (++n === 1) throw new Error('blip'); return 'fine' }, { legacyTimeoutMs: 1 }))).toBe('fine')
    let m = 0
    await expect(runStage('b', async () => { m++; throw new Error('down') }, { legacyTimeoutMs: 1 })).rejects.toThrow('down')
    expect(m).toBe(2)
  })
  it('on, two not-ok results return the last one so the caller can say why; no second try without time for a real one', async () => {
    process.env.PIPELINE_V2 = 'on'
    let n = 0
    const r = await runStage('c', async () => ({ ok: false, n: ++n }), { legacyTimeoutMs: 1, isOk: x => x.ok })
    expect(r.n).toBe(2)
    let k = 0
    await runStage('d', async () => ({ ok: false, k: ++k }), { legacyTimeoutMs: 1, isOk: x => x.ok, remainingMs: () => 30_000 })
    expect(k).toBe(1)
  })
  it('the budget leaves room inside the route’s 800 seconds', () => {
    expect(BUILD_BUDGET_MS).toBeLessThan(800_000)
    expect(BUILD_BUDGET_MS).toBeGreaterThanOrEqual(480_000)
  })
  it('all four spec paths in the route run through it, with no hand-made timers left', () => {
    const route = readFileSync('src/app/api/generate/route.ts', 'utf8')
    for (const l of ['website-spec', 'app-spec', 'saas-spec', 'mobile-spec']) expect(route, l).toContain(`runStage('${l}'`)
    expect(route).not.toMatch(/(specTimer|appTimer|saasTimer|mobTimer) = setTimeout/)
  })
})

describe('the completeness score', () => {
  const asFiles = (f: Record<string, string>) => f
  const website = () => { const d = DEMOS[0]; const spec = planWebsite(d.prompt, { seed: d.seed, facts: d.facts }); const files = renderWebsite(spec, d.copy).files as Record<string, string>; return { d, spec, files } }
  it('weights add to 100 and the target is 90', () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100)
    expect(SCORE_TARGET).toBe(90)
  })
  it('a real website build scores, and the score is explained group by group', () => {
    const { d, spec, files } = website()
    const input = { kind: 'website' as const, name: d.copy.brand, prompt: d.prompt, files: asFiles({ ...files, ...buildLaunchPack({ kind: 'website', name: d.copy.brand, prompt: d.prompt, files, plan: summaryFromWebsite(spec, d.copy, d.prompt) }) }) }
    const s = scoreProject(input)
    expect(s.total).toBeGreaterThan(50)
    expect(s.groups.map(g => g.id)).toEqual(['works', 'looks', 'words', 'launch', 'security'])
    for (const g of s.groups) { expect(g.earned).toBeLessThanOrEqual(g.weight); expect(g.earned).toBeGreaterThanOrEqual(0) }
    const doc = scoreDoc(s, d.copy.brand)
    expect(doc).toContain(`${s.total} out of 100`)
    expect(doc).toContain('does not mean the product works for every real customer')
  })
  it('the pack carries the score so the person sees it', () => {
    const { d, files } = website()
    const pack = buildLaunchPack({ kind: 'website', name: d.copy.brand, prompt: d.prompt, files })
    expect(pack['BUILD_SCORE.md']).toMatch(/\*\*\d+ out of 100\.\*\*/)
  })
  it('problems lower it: a secret key, a dead button and filler text', () => {
    const clean = { 'src/App.tsx': 'export default function App(){return <main><h1>Open daily</h1><button onClick={() => go()}>Book</button></main>}' }
    const bad = { 'src/App.tsx': "const K = 'sk_live_" + 'a'.repeat(30) + "'\nexport default function App(){return <main><p>Lorem ipsum dolor sit amet</p><button onClick={() => {}}>Book</button></main>}" }
    const a = scoreProject({ kind: 'website', name: 'x', prompt: 'x', files: clean })
    const b = scoreProject({ kind: 'website', name: 'x', prompt: 'x', files: bad })
    expect(b.total).toBeLessThan(a.total)
    expect(b.missing.join('\n')).toContain('API keys')
    expect(scoreProject({ kind: 'website', name: 'x', prompt: 'x', files: {} }).groups.find(g => g.id === 'works')?.earned).toBe(0)
  })
  it('prints what each demo build scores today, so the number is known', () => {
    const rows: string[] = []
    const a = DEMO_APPS[0]; const af = renderApp(planApp(a.prompt, { seed: a.seed }), a.model).files as Record<string, string>
    const m = MOBILE_DEMOS[0]; const mf = renderMobileApp(planMobile(m.prompt, { seed: m.seed }), m.model).files as Record<string, string>
    const w = website()
    for (const [kind, name, prompt, files, plan] of [
      ['website', w.d.copy.brand, w.d.prompt, w.files, summaryFromWebsite(w.spec, w.d.copy, w.d.prompt)],
      ['webapp', a.model.appName, a.prompt, af, summaryFromApp('webapp', planApp(a.prompt, { seed: a.seed }), a.model, a.prompt)],
      ['mobile', m.model.appName, m.prompt, mf, summaryFromApp('mobile', planMobile(m.prompt, { seed: m.seed }), m.model, m.prompt)],
    ] as const) {
      const pack = buildLaunchPack({ kind, name, prompt, files, plan })
      const s = scoreProject({ kind, name, prompt, files: { ...files, ...pack } })
      rows.push(`${kind}: ${s.total} (${s.groups.map(g => `${g.id} ${g.earned}/${g.weight}`).join(', ')})`)
    }
    console.log('SCORES\n' + rows.join('\n'))
    expect(rows).toHaveLength(3)
  })
})
