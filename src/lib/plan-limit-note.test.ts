import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { isPlanLimitResponse, PLAN_LIMIT_NOTE, FREE_PLAN_PREVIEWS_PER_DAY } from './plan-limit-note'

describe('daily plan-preview limit note', () => {
  it('recognises the limit response and nothing else', () => {
    expect(isPlanLimitResponse(429, { error: 'Free plan-preview limit reached for today.' })).toBe(true)
    expect(isPlanLimitResponse(429, null)).toBe(true)
    expect(isPlanLimitResponse(429, { error: 'Too many requests' })).toBe(false)
    expect(isPlanLimitResponse(500, { error: 'Free plan-preview limit reached for today.' })).toBe(false)
    expect(isPlanLimitResponse(200)).toBe(false)
  })
  it('says what happened and what to do, in plain words', () => {
    expect(PLAN_LIMIT_NOTE).toContain(`${FREE_PLAN_PREVIEWS_PER_DAY} free plan previews`)
    expect(PLAN_LIMIT_NOTE).not.toContain('go ahead')
    expect(PLAN_LIMIT_NOTE).toContain('24 hours')
  })
  it('matches the limit the server enforces', () => {
    expect(readFileSync('src/app/api/generate/route.ts', 'utf8')).toContain(`FREE_PLAN_CALLS_PER_DAY = ${FREE_PLAN_PREVIEWS_PER_DAY}`)
  })
  it('is used by the chat panel when the plan step is refused', () => {
    expect(readFileSync('src/components/editor/ChatPanel.tsx', 'utf8')).toContain('isPlanLimitResponse(')
  })
})
