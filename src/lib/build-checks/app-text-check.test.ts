import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { appFiller, appProse, checkAppText } from './app-text-check'
import { validateModel, normalizeModel } from '../app-spec/model'
import { DEMO_APPS } from '../app-spec/demo-models'
import type { ModelCall } from '../build-spec/types'
import type { AppModel } from '../app-spec/types'

const say = (value: unknown): ModelCall => async () => ({ text: JSON.stringify(value), inputTokens: 1, outputTokens: 1 })
const down: ModelCall = async () => { throw new Error('down') }
const demo = DEMO_APPS[0]
const good = (): AppModel => structuredClone(demo.model)
const valid = (m: AppModel) => validateModel(normalizeModel(m)).map(String)
const sloppy = () => { const m = good(); m.homeIntro = 'A seamless, cutting-edge way to run your day 🚀'; return m }

describe('app text check', () => {
  it('finds nothing in the sample apps written to the rules', () => {
    for (const d of DEMO_APPS) expect(appFiller(d.model, d.prompt), d.prompt).toEqual([])
  })
  it('looks only at words people read, never at ids, choices or sample rows', () => {
    const paths = appProse(good()).map(l => l.path)
    expect(paths).toContain('homeIntro')
    expect(paths.some(p => /\.id$|options|sample|\.title$|\.status$/.test(p))).toBe(false)
  })
  it('rewrites the failing text once and says so only when it passes', async () => {
    const r = await checkAppText(sloppy(), demo.prompt, { write: say({ fixes: { homeIntro: demo.model.homeIntro, appName: 'Changed without being asked' } }), validate: valid })
    expect(r.model.homeIntro).toBe(demo.model.homeIntro)
    expect(r.model.appName).toBe(demo.model.appName)
    expect(r.notes.join(' ')).toContain('fixed 1 of 1')
  })
  it('keeps the build and records what is left when the rewrite fails', async () => {
    const r = await checkAppText(sloppy(), demo.prompt, { write: down, validate: valid })
    expect(r.model.homeIntro).toBe(sloppy().homeIntro)
    expect(r.notes.join(' ')).toContain('filler remains in homeIntro')
    expect(r.notes.join(' ')).not.toContain('fixed')
  })
  it('refuses a rewrite that breaks the app’s own rules', async () => {
    const r = await checkAppText(sloppy(), demo.prompt, { write: say({ fixes: { homeIntro: 'x'.repeat(2000) } }), validate: valid })
    expect(r.model.homeIntro).toBe(sloppy().homeIntro)
  })
  it('asks nothing when the text is clean', async () => {
    let asked = 0
    const r = await checkAppText(good(), demo.prompt, { write: async () => { asked++; return { text: '{}', inputTokens: 0, outputTokens: 0 } }, validate: valid })
    expect(r.notes).toEqual(['text check: passed'])
    expect(asked).toBe(0)
  })
  it('runs for web apps, SaaS and mobile only when BUILD_CHECKS is on', () => {
    const route = readFileSync('src/app/api/generate/route.ts', 'utf8')
    expect(route.match(/checkText: process\.env\.BUILD_CHECKS === 'on'/g)).toHaveLength(2)
    expect(route).toContain("checks: process.env.BUILD_CHECKS === 'on' ? { review:")
  })
})
