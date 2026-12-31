import { describe, expect, it } from 'vitest'
import { adsEditorCsv, readPlan } from './ad-plan'

describe('ad campaign file', () => {
  const plan = readPlan('Here: {"campaign":"Salon","dailyBudget":10,"keywords":["=cmd","salon near me"],"headlines":["Book today","Walk ins welcome","A very long headline that runs past thirty"],"descriptions":["Cuts and colour.","Open all week."]}')!
  it('keeps to Google limits and needs enough to run', () => {
    expect(plan.headlines.every(h => h.length <= 30)).toBe(true)
    expect(readPlan('{"headlines":["a"]}')).toBeNull()
  })
  it('writes everything paused and lets no cell run as a formula', () => {
    const csv = adsEditorCsv(plan, 'https://x.example', 12)
    expect(csv).toContain('"Paused"')
    expect(csv).toContain(`"'=cmd"`)
    expect(csv).not.toContain('Enabled')
  })
})
