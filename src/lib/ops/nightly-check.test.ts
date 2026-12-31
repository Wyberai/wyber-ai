import { describe, expect, it } from 'vitest'
import { mayLoad, openAndWatch, verdict } from './nightly-check'

describe('what a checked page may load', () => {
  it('reads public https only, sends nothing and leaves our counters alone', () => {
    expect(mayLoad('https://abc.supabase.co/rest/v1/items', 'GET')).toBe(true)
    for (const url of ['http://127.0.0.1:9001/next', 'https://127.0.0.1/x', 'https://[::1]/', 'https://localhost./', 'https://box.internal/', 'http://example.com/', 'file:///etc/passwd', 'https://wyberai.com/api/track']) {
      expect(mayLoad(url, 'GET'), url).toBe(false)
    }
    expect(mayLoad('https://example.com/', 'POST')).toBe(false)
  })
})

// Needs a Chrome on this computer: set LOCAL_CHROME_PATH to run it.
describe.skipIf(!process.env.LOCAL_CHROME_PATH)('opening a published page', () => {
  const page = (script: string) => `<div id="root"></div><script>${script}</script>`
  it('lets an app use what a visitor could, and still reports a real crash', async () => {
    const fine = page('localStorage.setItem("a", "1"); fetch("https://example.invalid/x", { method: "POST" }).then(() => 1); document.getElementById("root").textContent = location.pathname')
    expect(await openAndWatch(fine, 'https://wyberai.com/app/demo')).toBeNull()
    expect(await openAndWatch(page('document.getElementById("root").textContent = "x"; missing()'))).toContain('missing is not defined')
  }, 60_000)
})

describe('what the nightly check calls broken', () => {
  it('reports a crash or an empty page, and ignores browser noise', () => {
    expect(verdict(['Uncaught TypeError: x is undefined'], 40)).toBe('TypeError: x is undefined')
    expect(verdict([], 0)).toContain('nothing on it')
    expect(verdict(['ResizeObserver loop limit exceeded'], 40)).toBeNull()
    expect(verdict([], 40)).toBeNull()
  })
})
