import { describe, it, expect, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { generateApp } from './app-spec'
import { matchesAnyShape, validateIntentChoice, buildIntentPrompt, APP_LIMITS } from './app-spec/intents'
import { chooseShape, NOT_A_RECORD_APP } from './app-spec/choose'
import { generateMobileApp } from './mobile-spec'
import { DEMO_APPS } from './app-spec/demo-models'
import { WEBAPP_LAUNCH_READY_CONTRACT, checkLaunchReady, launchReadyIssues } from './launch-ready'
import { MOBILE_LAUNCH_READY_CONTRACT, checkMobileReady } from './mobile-ready'
import { toOpenShapePrompt, openShapeFile, openShapeMarker, isOpenShape, OPEN_WEBAPP_CONTRACT, OPEN_MOBILE_CONTRACT } from './open-shape'

afterEach(() => { delete process.env.SPEC_FIT_CHECK })

const reply = (text: string) => ({ text, inputTokens: 1, outputTokens: 1 })
/** A model that answers the shape question with `shape`, and records what else it was asked. */
function model(shape: string) {
  const asked: string[] = []
  return {
    asked,
    call: async (system: string) => {
      asked.push(system)
      if (system.includes('You choose the shape')) return reply(JSON.stringify({ primary: shape, secondary: null, notBuilt: [] }))
      return reply(JSON.stringify(DEMO_APPS[0].model))
    },
  }
}

describe('a brief that is not about records leaves the templates', () => {
  it('web: stops after the one shape question, before any design or template work', async () => {
    const m = model('other')
    const r = await generateApp({ prompt: 'A mortgage calculator with charts', seed: 's' }, { writeModel: m.call })
    expect(r).toMatchObject({ ok: false, reason: NOT_A_RECORD_APP })
    expect(m.asked).toHaveLength(1)
    expect(m.asked[0]).toContain('Choose "other"')
  })

  it('mobile: the same', async () => {
    const m = model('other')
    const r = await generateMobileApp({ prompt: 'A quiz game for kids', seed: 's' }, { writeModel: m.call })
    expect(r).toMatchObject({ ok: false, reason: NOT_A_RECORD_APP })
    expect(m.asked).toHaveLength(1)
  })

  it('a record app still gets the tested template', async () => {
    const r = await generateApp({ prompt: DEMO_APPS[0].prompt, seed: 's' }, { writeModel: model('billing').call })
    expect(r.ok).toBe(true)
  })

  it('SPEC_FIT_CHECK=off puts the old behaviour back', async () => {
    process.env.SPEC_FIT_CHECK = 'off'
    const m = model('other')
    const r = await generateApp({ prompt: DEMO_APPS[0].prompt, seed: 's' }, { writeModel: m.call })
    expect(r.ok).toBe(true)
    expect(m.asked[0]).not.toContain('Choose "other"')
  })

  it('when the shape question fails, only a brief with no record word at all is refused', async () => {
    const broken = async () => { throw new Error('down') }
    const ask = (p: string) => chooseShape(p, broken, () => {}, APP_LIMITS, {}, true)
    expect((await ask('A mortgage calculator with charts')).fits).toBe(false)
    expect((await ask('Appointment book for my clinic')).fits).toBe(true)
    expect(matchesAnyShape('A flashcard app with spaced repetition')).toBe(false)
  })

  it('SaaS, which does not ask for the option, cannot get "other"', async () => {
    expect(validateIntentChoice({ primary: 'other', secondary: null, notBuilt: [] })).not.toEqual([])
    expect(buildIntentPrompt('x').system).not.toContain('"other"')
    const r = await chooseShape('A mortgage calculator', model('other').call, () => {})
    expect(r).toMatchObject({ chosen: false, fits: true })
  })
})

describe('an open-shape build is not pushed back into a record app', () => {
  const contracts = { web: WEBAPP_LAUNCH_READY_CONTRACT, mobile: MOBILE_LAUNCH_READY_CONTRACT }

  it('swaps only the record contract and keeps the rest of the prompt', () => {
    expect(toOpenShapePrompt(`BASE${WEBAPP_LAUNCH_READY_CONTRACT}RULES`, contracts)).toBe(`BASE${OPEN_WEBAPP_CONTRACT}RULES`)
    expect(toOpenShapePrompt(`BASE${MOBILE_LAUNCH_READY_CONTRACT}RULES`, contracts)).toBe(`BASE${OPEN_MOBILE_CONTRACT}RULES`)
    expect(toOpenShapePrompt('no contract here', contracts)).toBe('no contract here')
  })

  const calculator = {
    'src/App.tsx': { content: "export default function App() { document.title = 'Loan calculator'; return <label>Amount <input className=\"focus-visible:ring-2\" /></label> }" },
  }
  const marked = (files: Record<string, { content: string }>, type: string) => ({ ...files, [openShapeFile(type)]: { content: openShapeMarker() } })

  it('web: without the marker the checker asks a calculator for record features; with it, it does not', () => {
    const before = launchReadyIssues(calculator).map(i => i.detail).join(' | ')
    expect(before).toMatch(/CSV|db module|Privacy|sample/i)
    const after = checkLaunchReady(marked(calculator, 'app'))
    expect(after.items.map(i => i.id)).toEqual(['no-fake-sync', 'focus', 'title', 'no-invented-claims'])
    expect(after.passed).toBe(after.total)
  })

  it('web: honesty is still checked', () => {
    const claims = marked({ 'src/App.tsx': { content: "localStorage.setItem('a','b'); export default () => <p>Bank-grade security</p>" } }, 'app')
    const failed = checkLaunchReady(claims).items.filter(i => !i.ok).map(i => i.id)
    expect(failed).toEqual(expect.arrayContaining(['honest-storage', 'no-invented-claims']))
  })

  it('mobile: drops the record checks, keeps access and honesty', () => {
    const game = { 'App.tsx': { content: 'export default function App() { return null }' } }
    expect(checkMobileReady(game).items.map(i => i.id)).toContain('export-delete')
    const ids = checkMobileReady(marked(game, 'mobile')).items.map(i => i.id)
    for (const gone of ['db-module', 'demo-labelled', 'export-delete', 'state-coverage', 'owner-details']) expect(ids).not.toContain(gone)
    expect(ids).toEqual(expect.arrayContaining(['a11y', 'safe-area', 'no-invented-claims']))
  })

  it('the marker is found for both layouts', () => {
    expect(isOpenShape({ 'app-shape.json': 1 })).toBe(true)
    expect(isOpenShape({ 'src/app-shape.json': 1 })).toBe(true)
    expect(isOpenShape({})).toBe(false)
  })

  it('server and editor are wired', () => {
    const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8')
    const route = read('src/app/api/generate/route.ts')
    expect(route.match(/reason === NOT_A_RECORD_APP\) buildOpenShape\(\)/g)).toHaveLength(2)
    expect(route).toContain("'X-App-Shape': openShape ? 'open' : ''")
    expect(route.indexOf('const buildOpenShape')).toBeLessThan(route.indexOf("[app-spec] falling back"))
    const chat = read('src/components/editor/ChatPanel.tsx')
    expect(chat).toContain("res.headers.get('X-App-Shape') === 'open'")
    expect(chat).toContain("appShape: isOpenShape(")
  })
})
