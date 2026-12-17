import { describe, it, expect, afterEach } from 'vitest'
import { generateMobileApp, askMobileDirection } from './index'
import { planMobile } from './plan'
import { MOBILE_DEMOS } from './demo'
import { MOBILE_DIRECTIONS } from '../mobile-directions'
import { MemoryDesignRegistry } from '../build-spec/design-registry'

const before = process.env.REFERENCE_PLAYBOOK
afterEach(() => { if (before === undefined) delete process.env.REFERENCE_PLAYBOOK; else process.env.REFERENCE_PLAYBOOK = before })

const d = MOBILE_DEMOS[0]
const shape = { text: JSON.stringify({ primary: 'billing', secondary: null, notBuilt: [] }), inputTokens: 0, outputTokens: 0 }
const dir = (id: string) => ({ text: JSON.stringify({ id }), inputTokens: 3, outputTokens: 3 })
const model = { text: JSON.stringify(d.model), inputTokens: 1, outputTokens: 1 }
const writer = (pick: string, seen?: string[]) => async (sys: string, user: string) => {
  if (/^You choose the shape/.test(sys)) return shape
  if (/visual design direction for a new MOBILE app/.test(sys)) { seen?.push(user); return dir(pick) }
  return model
}
const OTHER = MOBILE_DIRECTIONS.find(x => x.id !== planMobile(d.prompt, { seed: d.seed }).direction.id)!.id

describe('the mobile art director', () => {
  it('is not asked unless the playbook switch is on, so nothing changes by default', async () => {
    delete process.env.REFERENCE_PLAYBOOK
    const seen: string[] = []
    const r = await generateMobileApp({ prompt: d.prompt, seed: d.seed }, { writeModel: writer(OTHER, seen) })
    expect(seen).toEqual([])
    expect(r.ok && r.spec.direction.id).toBe(planMobile(d.prompt, { seed: d.seed }).direction.id)
  })
  it('when on, its choice is used, and the category playbook is in front of it', async () => {
    process.env.REFERENCE_PLAYBOOK = 'on'
    const seen: string[] = []
    const r = await generateMobileApp({ prompt: 'Patient app for a family dental clinic: book visits and see what I owe', seed: 's1' }, { writeModel: writer(OTHER, seen) })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.spec.direction.id).toBe(OTHER)
    expect(r.notes.join()).toContain('art director chose ' + OTHER)
    expect(seen[0]).toContain('Reference for a dental clinic')
  })
  it('an id it does not know is ignored, and a direction the person chose always wins', async () => {
    process.env.REFERENCE_PLAYBOOK = 'on'
    expect(await askMobileDirection('x', async () => dir('not-a-direction'), () => {})).toBeNull()
    const r = await generateMobileApp({ prompt: d.prompt, seed: d.seed }, { writeModel: writer('not-a-direction') })
    expect(r.ok && r.spec.direction.id).toBe(planMobile(d.prompt, { seed: d.seed }).direction.id)
    const chosen = MOBILE_DIRECTIONS[3].id
    const own = await generateMobileApp({ prompt: d.prompt, seed: d.seed, directionId: chosen }, { writeModel: writer(OTHER) })
    expect(own.ok && own.spec.direction.id).toBe(chosen)
  })
  it('the unique-design rule still applies: two owners with the same suggestion get different layouts', async () => {
    process.env.REFERENCE_PLAYBOOK = 'on'
    const registry = new MemoryDesignRegistry()
    const layouts = new Set<string>()
    for (let i = 0; i < 8; i++) {
      const r = await generateMobileApp({ prompt: d.prompt, seed: 'owner-' + i }, { writeModel: writer(OTHER), designs: registry })
      if (r.ok) layouts.add(JSON.stringify(r.spec.layout) + r.spec.direction.id)
    }
    expect(layouts.size).toBe(8)
  })
})
