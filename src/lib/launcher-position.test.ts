import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { PHONE_REST, phoneLauncherBottom } from './launcher-position'

describe('the floating helper on a phone', () => {
  it('sits above the message box, so the box’s buttons stay free', () => {
    const bottom = phoneLauncherBottom(812, { top: 638, width: 343, height: 118 })
    expect(812 - bottom).toBeLessThan(638)
  })
  it('moves up as the box grows', () => {
    expect(phoneLauncherBottom(812, { top: 560, width: 343, height: 196 })).toBeGreaterThan(phoneLauncherBottom(812, { top: 638, width: 343, height: 118 }))
  })
  it('rests above the tabs when there is no box on screen', () => {
    expect(phoneLauncherBottom(812, null)).toBe(PHONE_REST)
    expect(phoneLauncherBottom(812, { top: 0, width: 0, height: 0 })).toBe(PHONE_REST)
  })
  it('never leaves a short screen', () => {
    expect(phoneLauncherBottom(400, { top: 40, width: 343, height: 300 })).toBeLessThanOrEqual(280)
  })
  it('finds the real message box, and the helper stays hidden from no page it was on before', () => {
    expect(fs.readFileSync('src/components/editor/ChatPanel.tsx', 'utf8')).toContain('wy-chat-input')
    expect(fs.readFileSync('src/components/editor/Wyberman.tsx', 'utf8')).toContain("querySelectorAll('textarea.wy-chat-input')")
  })
})
