import { describe, it, expect, vi, afterEach } from 'vitest'
import vm from 'node:vm'
import { buildPreviewHtml, BLANK_SCREEN_MS, LIBRARY_LIMIT_MS, SLOW_NOTICE_MS } from './shell'

afterEach(() => { vi.useRealTimers() })

/** Runs the preview page's own watchdog script against a stand-in page, with fake time. */
function boot() {
  vi.useFakeTimers()
  const html = buildPreviewHtml('console.log(1)')
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes('__wyberStarted'))!
  const errors: string[] = []
  let children = 0
  let observe = () => {}
  let loading: { remove(): void } | null = { remove: () => { loading = null } }
  const note = { textContent: 'Loading preview…' }
  const fallback = { style: { display: 'none' } }
  const window: any = { addEventListener: () => {}, parent: { postMessage: (m: { message: string }) => errors.push(m.message) } }
  const document = {
    getElementById: (id: string) => id === 'root' ? { get childElementCount() { return children } }
      : id === 'wyber-loading' ? loading : id === 'wyber-loading-text' ? note : id === 'wyber-fallback' ? fallback : null,
  }
  class MutationObserver { constructor(fn: () => void) { observe = fn } observe() {} }
  vm.runInNewContext(script, { window, document, MutationObserver, setTimeout, clearTimeout })
  return {
    window, errors, note, fallback,
    isLoading: () => !!loading,
    render: () => { children = 1; observe() },
    wait: (ms: number) => vi.advanceTimersByTime(ms),
  }
}

describe('in-app mobile preview loading', () => {
  it('a slow library download is not an error: it says it is still loading, then shows the app', () => {
    const p = boot()
    p.wait(SLOW_NOTICE_MS + 4_000)
    expect(p.errors).toEqual([])
    expect(p.note.textContent).toContain('Still loading')
    p.window.__wyberStarted()
    p.render()
    p.wait(LIBRARY_LIMIT_MS)
    expect(p.errors).toEqual([])
    expect(p.isLoading()).toBe(false)
    expect(p.fallback.style.display).toBe('none')
  })

  it('gives up if the libraries never arrive', () => {
    const p = boot()
    p.wait(LIBRARY_LIMIT_MS - 1)
    expect(p.errors).toEqual([])
    p.wait(1)
    expect(p.errors).toEqual(['timeout'])
    expect(p.isLoading()).toBe(false)
  })

  it('an app that started but stays blank is still reported', () => {
    const p = boot()
    p.wait(20_000)
    p.window.__wyberStarted()
    p.wait(BLANK_SCREEN_MS)
    expect(p.errors).toEqual(['timeout'])
    expect(p.fallback.style.display).toBe('flex')
  })

  it('a library that fails to download is reported at once, only once', () => {
    const p = boot()
    p.window.__wyberLoadFailed()
    p.wait(LIBRARY_LIMIT_MS)
    expect(p.errors).toHaveLength(1)
    expect(p.errors[0]).toContain('could not be downloaded')
  })

  it('the app module reports that it started, and reports a failed import', () => {
    const html = buildPreviewHtml("import x from 'y'\nx()")
    expect(html).toContain('<script type="module" onerror="window.__wyberLoadFailed()">\nwindow.__wyberStarted&&window.__wyberStarted();\nimport x from')
    // The loading notice must sit outside #root, or the blank-screen check would think the app had rendered.
    expect(html).toContain('<div id="root"></div>\n<div id="wyber-loading">')
  })
})
