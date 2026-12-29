import { describe, expect, it, vi } from 'vitest'
import { WYBER_BRIDGE_SNIPPET, WYBER_PROBE_GUARD_SRC } from '@/lib/wyber-preview/bridge'
import { newIssues, type ProbeIssue } from './probe'

describe('while the screen check runs', () => {
  const setup = () => {
    const fetch = vi.fn(async () => 'ok')
    const beacon = vi.fn(() => true)
    const window = { fetch, navigator: { sendBeacon: beacon } } as Record<string, any>
    let busy = false
    new Function('window', 'busy', `${WYBER_PROBE_GUARD_SRC};guardWrites(busy)`)(window, () => busy)
    return { window, fetch, beacon, check: (on: boolean) => { busy = on } }
  }

  it('lets reads through and stops writes, only while checking', async () => {
    const { window, fetch, beacon, check } = setup()
    await window.fetch('/x', { method: 'POST' })
    check(true)
    await window.fetch('/x')
    await expect(window.fetch('/x', { method: 'DELETE' })).rejects.toThrow('screen check')
    await expect(window.fetch({ method: 'PATCH' })).rejects.toThrow('screen check')
    expect(window.navigator.sendBeacon('/x')).toBe(false)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(beacon).not.toHaveBeenCalled()
  })

  it('is part of the preview script', () => {
    expect(() => new Function(WYBER_BRIDGE_SNIPPET)).not.toThrow()
    expect(WYBER_BRIDGE_SNIPPET).toContain('guardWrites(function(){return probing})')
  })
})

describe('newIssues', () => {
  const issue = (view: string, detail: string): ProbeIssue => ({ kind: 'broken-image', view, detail })
  it('leaves out faults that were already there', () => {
    const before = [issue('Home', '1 of 4 images failed to load')]
    expect(newIssues(before, [issue('Home', '2 of 4 images failed to load'), issue('Menu', '1 of 2 images failed to load')])).toEqual([issue('Menu', '1 of 2 images failed to load')])
    expect(newIssues(null, before)).toEqual(before)
  })
})
