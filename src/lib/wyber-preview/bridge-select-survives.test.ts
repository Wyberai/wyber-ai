import { describe, it, expect } from 'vitest'
import vm from 'node:vm'
import { WYBER_BRIDGE_SNIPPET } from './bridge'
import { needsEditModeResend } from '../preview-frame'

// A page that never throws and answers every property with something harmless, so the real bridge script can run on it in plain Node.
function stub(): unknown {
  const fn = function () { return stub() } as unknown as Record<string, unknown>
  return new Proxy(fn, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : stub()),
    set: () => true,
    apply: () => stub(),
    construct: () => stub() as object,
  })
}

/** Runs the real bridge script on a fake page and returns what the page posts to the editor, and a way to send it messages. */
function loadBridge() {
  const posted: Array<Record<string, unknown>> = []
  const listeners: Record<string, Array<(e: unknown) => void>> = {}
  const timers: Array<() => void> = []
  const win: Record<string, unknown> = {
    parent: { postMessage: (m: Record<string, unknown>) => { posted.push(m) } },
    addEventListener: (type: string, fn: (e: unknown) => void) => { (listeners[type] ||= []).push(fn) },
    removeEventListener: () => {},
    location: { href: 'about:srcdoc', search: '', hash: '' },
    innerWidth: 800, innerHeight: 600,
    getComputedStyle: () => stub(),
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
  }
  const doc = stub() as Record<string, unknown>
  const ctx = vm.createContext({ window: win, document: doc, setInterval: (fn: () => void) => { timers.push(fn); return 1 }, setTimeout: () => 1, clearTimeout() {}, clearInterval() {}, console, Math, Date, JSON, String, Number, Object, Array, parseFloat, parseInt, isNaN })
  vm.runInContext(WYBER_BRIDGE_SNIPPET.replace(/^\/\*[^*]*\*\//, ''), ctx)
  const send = (data: unknown) => (listeners.message || []).forEach(fn => fn({ data }))
  return { posted, send, tick: () => timers.forEach(fn => fn()) }
}

const beats = (posted: Array<Record<string, unknown>>) => posted.filter(m => m.type === 'wyber-heartbeat')

describe('Select mode survives a rebuild', () => {
  it('a fresh page announces itself at once, and says Select is off', () => {
    const { posted } = loadBridge()
    const first = beats(posted)[0]
    expect(first).toBeTruthy()
    expect(first.selecting).toBe(false)
  })

  it('the heartbeat reports Select on once the editor has turned it on, and off again after', () => {
    const page = loadBridge()
    page.send({ type: 'wyber-edit-mode', on: true })
    page.posted.length = 0; page.tick()
    expect(beats(page.posted)[0].selecting).toBe(true)
    page.send({ type: 'wyber-edit-mode', on: false })
    page.posted.length = 0; page.tick()
    expect(beats(page.posted)[0].selecting).toBe(false)
  })

  it('the editor answers a page that is not selecting while Select should be on', () => {
    expect(needsEditModeResend(true, { selecting: false })).toBe(true)
    expect(needsEditModeResend(true, {})).toBe(true) // a page built before the flag existed
    expect(needsEditModeResend(true, { selecting: true })).toBe(false)
    expect(needsEditModeResend(false, { selecting: false })).toBe(false)
    expect(needsEditModeResend(false, null)).toBe(false)
  })

  it('end to end: a rebuilt page starts off, the editor sends "on", the page turns on', () => {
    const rebuilt = loadBridge()
    const beat = beats(rebuilt.posted)[0]
    // The editor saw the beat while Select was on, and sends the message the panel sends.
    expect(needsEditModeResend(true, beat)).toBe(true)
    rebuilt.send({ type: 'wyber-edit-mode', on: true })
    rebuilt.posted.length = 0; rebuilt.tick()
    expect(needsEditModeResend(true, beats(rebuilt.posted)[0])).toBe(false)
  })

  it('the panel uses the decision, through a ref so the once-registered handler sees the live value', () => {
    const src = require('node:fs').readFileSync('src/components/editor/PreviewPanel.tsx', 'utf8') as string
    expect(src).toContain('needsEditModeResend(editModeRef.current, e.data)')
    expect(src).toContain('editModeRef.current = editMode')
  })
})
