import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { leaveWarning } from './use-leave-warning'

describe('leave warning while a build runs', () => {
  it('asks the browser to confirm before leaving', () => {
    const e = { preventDefault: vi.fn(), returnValue: undefined as unknown }
    leaveWarning(e)
    expect(e.preventDefault).toHaveBeenCalled()
    expect(e.returnValue).toBe('')
  })
  it('is switched on by the chat panel only while a build is generating', () => {
    expect(readFileSync('src/components/editor/ChatPanel.tsx', 'utf8')).toContain('useLeaveWarning(isGenerating)')
  })
})
