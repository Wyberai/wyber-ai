import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { isRepeatSend, REPEAT_SEND_WINDOW_MS } from './repeat-send'

describe('identical message sent twice in a moment', () => {
  const last = { text: 'Change the title', at: 10_000 }
  it('is a repeat inside the window', () => {
    expect(isRepeatSend(last, 'Change the title', 10_500)).toBe(true)
    expect(isRepeatSend(last, '  Change the title  ', 10_000 + REPEAT_SEND_WINDOW_MS - 1)).toBe(true)
  })
  it('is not a repeat after the window, for different words, or with nothing sent before', () => {
    expect(isRepeatSend(last, 'Change the title', 10_000 + REPEAT_SEND_WINDOW_MS)).toBe(false)
    expect(isRepeatSend(last, 'Change the footer', 10_100)).toBe(false)
    expect(isRepeatSend(null, 'Change the title', 10_100)).toBe(false)
    expect(isRepeatSend(undefined, 'x', 1)).toBe(false)
    expect(isRepeatSend({ text: '', at: 1 }, '', 2)).toBe(false) // picture-only sends carry no text
  })
  it('is used by the chat box before it sends', () => {
    const src = readFileSync('src/components/editor/ChatPanel.tsx', 'utf8')
    expect(src).toContain('isRepeatSend(')
    expect(src).toContain('lastSendRef')
  })
})
