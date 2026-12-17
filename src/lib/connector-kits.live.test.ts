// @vitest-environment node
// The one-click connectors, run where a visitor meets them: inside the sealed frame a published app runs in (no cookies, no storage of its own),
// with the services' addresses answered by us. Sentry runs the real Sentry library. The others run their real wiring against a pretend script.
// Skipped unless LOCAL_CHROME_PATH points at Chrome.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { build, transform } from 'esbuild'
import { createServer, type Server } from 'node:http'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Browser, Frame, HTTPRequest, Page } from 'puppeteer-core'
import { KITS } from './connector-kits'
import { PUBLISHED_APP_SANDBOX, injectStorageShim } from './published-app-sandbox'

const chrome = process.env.LOCAL_CHROME_PATH
const kit = (id: string) => KITS.find(k => k.id === id)!
const DSN = 'https://abcdef0123456789abcdef0123456789@o111.ingest.sentry.io/222'
const PH_KEY = 'phc_' + 'a'.repeat(30)

describe.skipIf(!chrome)('one-click connectors in the sealed frame', () => {
  let browser: Browser, web: Server, page: Page, frame: Frame
  let base = '', dir = '', sentryBundle = ''
  const seen: string[] = []
  const bodies: Record<string, string[]> = {}
  const pageErrors: string[] = []
  let blockScripts = false
  const pause = (ms = 300) => new Promise(r => setTimeout(r, ms))
  const until = async (fn: () => boolean | Promise<boolean>, ms = 15_000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await pause(150) } return false }

  const appWith = async (ids: string[]) => {
    const parts: string[] = []
    for (const id of ids) {
      const value = id === 'sentry' ? DSN : id === 'google-analytics' ? 'G-ABCDEF1234' : id === 'posthog' ? PH_KEY : '+91 98450 12345'
      const parsed = kit(id).parse(value)!
      parts.push((await transform(kit(id).source(parsed), { loader: 'ts', format: 'iife' })).code)
    }
    return `<!doctype html><html><head></head><body><h1 id="app">App</h1><button id="boom" onclick="setTimeout(function(){ throw new Error('visitor hit this') }, 0)">boom</button><script>${parts.join('\n;\n')}</script></body></html>`
  }
  const open = async (ids: string[]) => {
    for (const k of Object.keys(bodies)) delete bodies[k]
    seen.length = 0; pageErrors.length = 0
    html = await appWith(ids)
    await page.goto(base + '/', { waitUntil: 'load' })
    for (let i = 0; i < 60; i++) {
      const child = page.frames().find(f => f !== page.mainFrame())
      if (child && await child.$('#app').catch(() => null)) { frame = child; return }
      await pause(250)
    }
    throw new Error('the app did not appear')
  }
  let html = ''

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'wyber-kits-'))
    writeFileSync(join(dir, 'sentry-entry.ts'), "import * as Sentry from '@sentry/browser'; (window as any).Sentry = Sentry")
    const out = await build({ entryPoints: [join(dir, 'sentry-entry.ts')], bundle: true, write: false, format: 'iife', nodePaths: [join(process.cwd(), 'node_modules')], define: { 'process.env.NODE_ENV': '"production"' } })
    sentryBundle = out.outputFiles[0].text

    web = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://x')
      let body = ''
      req.on('data', c => { body += c })
      req.on('end', () => {
        if (url.pathname === '/') { res.setHeader('Content-Type', 'text/html'); return res.end(`<!doctype html><iframe id="f" sandbox="${PUBLISHED_APP_SANDBOX}" style="width:900px;height:600px"></iframe><script>fetch('/doc',{method:'POST',body:'{}'}).then(r=>r.text()).then(t=>{document.getElementById('f').srcdoc=t})</script>`) }
        if (url.pathname === '/doc') { res.setHeader('Content-Type', 'text/plain'); return res.end(injectStorageShim(html, {})) }
        res.statusCode = 204; res.end()
      })
    })
    await new Promise<void>(done => web.listen(0, '127.0.0.1', done))
    base = `http://127.0.0.1:${(web.address() as { port: number }).port}`

    const puppeteer = (await import('puppeteer-core')).default
    browser = await puppeteer.launch({ executablePath: chrome, headless: true })
    page = await browser.newPage()
    page.on('pageerror', e => pageErrors.push(String(e)))
    await page.setRequestInterception(true)
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' }
    page.on('request', (r: HTTPRequest) => {
      const u = r.url()
      if (u.startsWith(base) || u.startsWith('data:') || u.startsWith('blob:') || u.startsWith('about:')) return void r.continue()
      seen.push(u)
      if (r.method() === 'OPTIONS') return void r.respond({ status: 204, headers: cors })
      if (r.method() === 'POST') (bodies[new URL(u).host] ??= []).push(r.postData() ?? '')
      if (/\.(js)(\?|$)/.test(u) || u.includes('/static/array.js')) {
        if (blockScripts) return void r.abort('blockedbyclient') // an ad blocker, a firewall, the service being down
        if (u.startsWith('https://js.sentry-cdn.com/')) return void r.respond({ status: 200, contentType: 'application/javascript', headers: cors, body: sentryBundle + ';if (window.sentryOnLoad) window.sentryOnLoad();' })
        if (u.includes('googletagmanager.com/gtag/js')) return void r.respond({ status: 200, contentType: 'application/javascript', headers: cors, body: 'window.__gtagLoaded = true' })
        if (u.includes('posthog.com/static/array.js')) return void r.respond({ status: 200, contentType: 'application/javascript', headers: cors, body: 'window.posthog = { init: function (k, c) { window.__ph = { key: k, host: c && c.api_host } } }' })
      }
      void r.respond({ status: 200, contentType: 'application/json', headers: cors, body: '{}' })
    })
  }, 120_000)
  afterAll(async () => { await browser?.close(); web?.close(); if (dir) rmSync(dir, { recursive: true, force: true }) })

  it('Sentry: the real library starts in the sealed frame and sends an error a visitor hits to the owner\'s project', async () => {
    blockScripts = false
    await open(['sentry'])
    expect(await until(() => seen.some(u => u.startsWith('https://js.sentry-cdn.com/abcdef0123456789abcdef0123456789.min.js')))).toBe(true)
    await until(async () => await frame.evaluate(() => !!(window as unknown as { Sentry?: { getClient?: () => unknown } }).Sentry?.getClient?.()))
    await frame.evaluate(() => (document.getElementById('boom') as HTMLElement).click())
    const sent = await until(() => (bodies['o111.ingest.sentry.io'] ?? []).some(b => b.includes('visitor hit this')))
    expect(sent, `requests seen: ${seen.join(', ')}`).toBe(true)
  }, 60_000)

  it('Google Analytics: loads the tag for the owner\'s measurement id and queues the visit', async () => {
    blockScripts = false
    await open(['google-analytics'])
    expect(await until(() => seen.some(u => u.includes('googletagmanager.com/gtag/js?id=G-ABCDEF1234')))).toBe(true)
    const queued = await frame.evaluate(() => JSON.stringify(((window as unknown as { dataLayer: unknown[] }).dataLayer ?? []).map(x => Array.from(x as ArrayLike<unknown>).slice(0, 2))))
    expect(queued).toContain('config')
    expect(queued).toContain('G-ABCDEF1234')
  }, 60_000)

  it('PostHog: loads its script and starts it with the owner\'s key and the US address', async () => {
    blockScripts = false
    await open(['posthog'])
    expect(await until(() => frame.evaluate(() => !!(window as unknown as { __ph?: unknown }).__ph))).toBe(true)
    expect(await frame.evaluate(() => (window as unknown as { __ph: unknown }).__ph)).toEqual({ key: PH_KEY, host: 'https://us.i.posthog.com' })
  }, 60_000)

  it('WhatsApp button: shows once, opens the owner\'s number in a new tab without giving the page away', async () => {
    await open(['whatsapp-button'])
    const link = await frame.evaluate(() => { const a = document.querySelectorAll('#wyber-whatsapp'); const el = a[0] as HTMLAnchorElement; return { n: a.length, href: el?.href, target: el?.target, rel: el?.rel } })
    expect(link).toEqual({ n: 1, href: 'https://wa.me/919845012345', target: '_blank', rel: 'noopener noreferrer' })
  }, 60_000)

  it('all of them together: no page errors, each does its job', async () => {
    blockScripts = false
    await open(['sentry', 'google-analytics', 'posthog', 'whatsapp-button'])
    expect(await until(() => frame.evaluate(() => !!(window as unknown as { __ph?: unknown }).__ph && !!document.getElementById('wyber-whatsapp')))).toBe(true)
    expect(pageErrors).toEqual([])
  }, 60_000)

  it('when a service\'s script is blocked (an ad blocker, a firewall, the service down), the app itself is not disturbed', async () => {
    blockScripts = true
    await open(['sentry', 'google-analytics', 'posthog', 'whatsapp-button'])
    await pause(1500)
    expect(await frame.evaluate(() => document.getElementById('app')?.textContent)).toBe('App')
    expect(await frame.$('#wyber-whatsapp')).not.toBeNull()
    expect(pageErrors).toEqual([])
    blockScripts = false
  }, 60_000)
})
