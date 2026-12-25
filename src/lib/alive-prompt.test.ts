import fs from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { alivePromptEnabled, cleanDirection, cleanWebAppPrompt, ownerNote } from './alive-prompt'
import { quietenPrompt } from './quiet-prompt'
import { WEBAPP_LAUNCH_READY_CONTRACT } from './launch-ready'
import { UNSLOP_WEBAPP_RULES } from './unslop'
import { WYBER_UI_KIT_PROMPT, WYBER_UI_KIT_PRIMARY_BY_TYPE } from './wyber-ui-kit'
import { renderDirectionBrief } from './direction-brief'
import { pickDirectionSmart } from './direction-classifier'

// The live web-app prompt, taken from the route itself so that a change there is noticed here.
function livePrompt(): string {
  const s = fs.readFileSync('src/app/api/generate/route.ts', 'utf8').replace(/\r\n/g, '\n')
  const a = s.indexOf('const SHOP_CATALOG_RULE'), f = s.indexOf('function buildSystemPrompt()'), end = s.indexOf('`\n}\n', f) + 4
  const body = s.slice(a, end).replace(/: string\b/g, '')
  const make = new Function('WYBER_UI_KIT_PROMPT', 'WYBER_UI_KIT_PRIMARY_BY_TYPE', body + '\nreturn buildSystemPrompt()')
  return quietenPrompt(make(WYBER_UI_KIT_PROMPT, WYBER_UI_KIT_PRIMARY_BY_TYPE), 'webapp').text + WEBAPP_LAUNCH_READY_CONTRACT + UNSLOP_WEBAPP_RULES
}

describe('alive prompt', () => {
  it('is off unless switched on, and only for web apps on the new stack', () => {
    expect(alivePromptEnabled('webapp', 2)).toBe(false)
    vi.stubEnv('ALIVE_PROMPT', 'on')
    expect(alivePromptEnabled('webapp', 2)).toBe(true)
    expect(alivePromptEnabled('webapp', undefined)).toBe(false)
    for (const t of ['website', 'saas', 'mobile']) expect(alivePromptEnabled(t, 2)).toBe(false)
    vi.unstubAllEnvs()
  })

  it('prices in the owner\'s currency, and says nothing when the country is unknown', () => {
    expect(ownerNote('IN', 'a sales dashboard')).toContain('₹')
    expect(ownerNote('ae', 'a sales dashboard')).toContain('AED')
    expect(ownerNote('US', 'tiffin orders in Pune')).toContain('₹')
    expect(ownerNote(null, 'a sales dashboard')).toBe('')
  })

  it('keeps the request no longer than the prompt it cleans', () => {
    expect(cleanWebAppPrompt(livePrompt()).text.length).toBeLessThanOrEqual(livePrompt().length)
  })

  it('finds every rule it cuts or rewords in the live prompt', () => {
    expect(cleanWebAppPrompt(livePrompt()).missed).toEqual([])
  })

  it('leaves none of the known contradictions', () => {
    const { text } = cleanWebAppPrompt(livePrompt())
    for (const gone of ['<file path=', '[plan:', 'App.tsx        ← ALWAYS second', 'mandatory on every web app', 'CONNECTOR HUB',
      'REAL-TIME SIMULATION', 'SPARKLINE IN EVERY', 'MAGNETIC CTA', 'MESH GRADIENT', 'HERO IMAGE IS NON-NEGOTIABLE', 'starts EMPTY', 'ALL useState in App.tsx']) {
      expect(text, gone).not.toContain(gone)
    }
    for (const kept of ['SELLING THINGS', 'COPY QUALITY', 'WYBER UI KIT', 'LR4 FLOWS', 'LR9 TRUTH', 'US4 SPACING', 'DONE MEANS']) expect(text, kept).toContain(kept)
  })

  it('keeps a direction\'s colour and type and drops its page layout', async () => {
    const { direction } = await pickDirectionSmart('booking app for my cricket nets', { id: null, projectType: 'webapp' })
    const out = cleanDirection(renderDirectionBrief(direction))
    expect(out).toContain('--primary')
    for (const gone of ['COMPOSITION:', 'HERO MEDIUM:', 'SIGNATURE MOVES', 'MOTION:']) expect(out).not.toContain(gone)
  })
})
