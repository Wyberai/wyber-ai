import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { HYDRATION_WATCHDOG, SLOW_MESSAGE, STUCK_MESSAGE } from './hydration-watchdog'

interface Node { id?: string; textContent: string; children: Node[]; style: { cssText: string }; removed: boolean; onclick?: () => void; setAttribute: () => void; appendChild: (n: Node) => void; remove: () => void }
const node = (): Node => {
  const n: Node = { textContent: '', children: [], style: { cssText: '' }, removed: false, setAttribute: () => {}, appendChild: c => { n.children.push(c) }, remove: () => { n.removed = true } }
  return n
}

/** Runs the real script against a stand-in page. */
function run() {
  vi.useFakeTimers()
  const body = node()
  const document = { readyState: 'loading', body, createElement: () => node() }
  const window: { __wyber_hydrated?: boolean } = {}
  new Function('window', 'document', HYDRATION_WATCHDOG)(window, document)
  const box = () => body.children.find(c => !c.removed)
  return { window, document, box, message: () => box()?.children[0].textContent ?? null }
}

afterEach(() => { vi.useRealTimers() })

describe('editor start-up warning', () => {
  it('says nothing when the editor starts in time', () => {
    const page = run()
    vi.advanceTimersByTime(8000)
    page.window.__wyber_hydrated = true
    vi.advanceTimersByTime(60000)
    expect(page.box()).toBeUndefined()
  })

  it('does not blame antivirus while the page is still downloading, however long it takes', () => {
    const page = run()
    vi.advanceTimersByTime(13000)
    expect(page.message()).toBe(SLOW_MESSAGE)
    vi.advanceTimersByTime(120000)
    expect(page.message()).toBe(SLOW_MESSAGE)
    expect(SLOW_MESSAGE).not.toMatch(/antivirus|kaspersky/i)
  })

  it('explains the likely block once everything has loaded and the editor still has not started', () => {
    const page = run()
    page.document.readyState = 'complete'
    vi.advanceTimersByTime(13000)
    expect(page.message()).toBe(SLOW_MESSAGE)
    vi.advanceTimersByTime(5000)
    expect(page.message()).toBe(STUCK_MESSAGE)
  })

  it('goes away when the editor starts late, and stays closed when closed', () => {
    const late = run()
    vi.advanceTimersByTime(13000)
    late.window.__wyber_hydrated = true
    vi.advanceTimersByTime(2000)
    expect(late.box()).toBeUndefined()

    const closed = run()
    vi.advanceTimersByTime(13000)
    closed.box()!.children[1].onclick!()
    vi.advanceTimersByTime(60000)
    expect(closed.box()).toBeUndefined()
  })

  it('is what the editor page loads, and both editor layouts still report that they started', () => {
    expect(readFileSync('src/app/project/[id]/page.tsx', 'utf8')).toContain("from '@/lib/hydration-watchdog'")
    for (const f of ['src/components/editor/IDELayout.tsx', 'src/components/editor/MobileLayout.tsx']) expect(readFileSync(f, 'utf8')).toContain('__wyber_hydrated = true')
  })
})
