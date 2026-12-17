// @vitest-environment node
// What we announce, run where a visitor meets it: inside the locked frame published apps run in, in a real browser.
// Supabase's own library (apps the AI wires itself), payments, form forwarding, visitor counts and error reports.
// Skipped unless LOCAL_CHROME_PATH points at Chrome.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { build } from 'esbuild'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer, type Server } from 'node:http'
import type { Browser, Frame, Page } from 'puppeteer-core'
import { injectStorageShim, PUBLISHED_APP_SANDBOX } from './published-app-sandbox'
import { injectAnalytics } from './analytics/track-snippet'
import { formsSnippet } from './app-connect/snippet'
import { clientSource } from './app-functions/client-file'

const chrome = process.env.LOCAL_CHROME_PATH

const MAIN = `import { createClient } from '@supabase/supabase-js'
import { buy } from './pay'

const supabase = createClient('__API__', 'sb_publishable_localcheck')
const out = (t: string) => { document.getElementById('out')!.textContent = t }
const on = (id: string, fn: () => void) => document.getElementById(id)!.addEventListener('click', fn)

on('signup', async () => { const r = await supabase.auth.signUp({ email: 'a@b.test', password: 'longpassword1' }); out(r.error ? 'error ' + r.error.message : 'signed in') })
on('who', async () => { const r = await supabase.auth.getSession(); out(r.data.session ? 'session ' + r.data.session.user.email : 'nobody') })
on('read', async () => { const r = await supabase.from('tk_customers').select('*'); out(r.error ? 'error ' + r.error.message : 'rows ' + r.data.length) })
on('pay', async () => { const r = await buy('plan'); out(r.ok ? 'payment ' + r.status : 'error ' + r.error) })
on('crash', () => setTimeout(() => { throw new Error('boom for the owner') }, 0))
document.getElementById('enquiry')!.addEventListener('submit', e => { e.preventDefault(); out('sent') })
`

const PAGE = `<!doctype html><html><head></head><body>
<button id="signup">sign up</button><button id="who">who</button><button id="read">read</button><button id="pay">pay</button><button id="crash">crash</button>
<form id="enquiry"><input name="name" value="Asha"><input name="phone" value="9000000001"><button id="send" type="submit">send</button></form>
<p id="out"></p></body></html>`

describe.skipIf(!chrome)('announced features inside the published frame', () => {
  let browser: Browser
  let web: Server
  let base = ''
  let dir = ''
  let page: Page
  let frame: Frame
  const got: { path: string; body: string }[] = []
  const errors: string[] = []

  const pause = (ms = 700) => new Promise(r => setTimeout(r, ms))
  // A payment tab takes the front, and a page behind it stops drawing: bring the app back first.
  const press = async (id: string) => { await page.bringToFront(); await frame.evaluate(() => { document.getElementById('out')!.textContent = '' }); await (await frame.$('#' + id))!.click() }
  const said = async () => { await frame.waitForFunction(() => !!document.getElementById('out')!.textContent, { timeout: 15_000, polling: 100 }); return frame.evaluate(() => document.getElementById('out')!.textContent) }
  const arrived = async (path: string) => { for (let i = 0; i < 40; i++) { const hit = got.find(g => g.path === path); if (hit) return hit; await pause(250) } return undefined }

  const open = async () => {
    await page.goto(base + '/', { waitUntil: 'load' })
    for (let i = 0; i < 60; i++) {
      const child = page.frames().find(f => f !== page.mainFrame())
      if (child && await child.$('#out').catch(() => null)) { frame = child; return }
      await pause(250)
    }
    throw new Error('the app did not appear in the frame')
  }

  beforeAll(async () => {
    let html = ''
    web = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://x')
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Access-Control-Allow-Headers', '*')
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,PATCH,OPTIONS')
      if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end() }
      let body = ''
      req.on('data', c => { body += c })
      req.on('end', () => {
        const json = (v: unknown) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(v)) }
        if (url.pathname === '/') {
          res.setHeader('Content-Type', 'text/html')
          // The same storage bridge SandboxedApp gives a published app.
          return res.end(`<!doctype html><iframe id="f" sandbox="${PUBLISHED_APP_SANDBOX}" style="width:900px;height:600px"></iframe><script>
            const seed = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('app:')) seed[k.slice(4)] = localStorage.getItem(k) }
            addEventListener('message', e => { const d = e.data; if (!d || !d.__wyberStorage) return; if (d.op === 'set') localStorage.setItem('app:' + d.k, d.v); if (d.op === 'remove') localStorage.removeItem('app:' + d.k) })
            fetch('/doc', { method: 'POST', body: JSON.stringify(seed) }).then(r => r.text()).then(t => { document.getElementById('f').srcdoc = t })
          </script>`)
        }
        if (url.pathname === '/doc') { res.setHeader('Content-Type', 'text/plain'); return res.end(injectStorageShim(html, JSON.parse(body || '{}'))) }
        got.push({ path: url.pathname, body })
        if (url.pathname === '/auth/v1/signup') {
          const user = { id: '11111111-1111-1111-1111-111111111111', email: 'a@b.test', aud: 'authenticated', role: 'authenticated' }
          return json({ access_token: 'aaa.bbb.ccc', refresh_token: 'rrr', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user })
        }
        if (url.pathname === '/rest/v1/tk_customers') return json([{ id: '1' }])
        if (url.pathname === '/api/app-fn') return json({ ok: true, orderId: 'o1', url: base + '/checkout-page' })
        if (url.pathname === '/checkout-page') { res.setHeader('Content-Type', 'text/html'); return res.end('<h1>pay here</h1>') }
        res.statusCode = 204
        res.end()
      })
    })
    await new Promise<void>(done => web.listen(0, '127.0.0.1', done))
    base = `http://127.0.0.1:${(web.address() as { port: number }).port}`

    dir = mkdtempSync(join(tmpdir(), 'wyber-frame-'))
    writeFileSync(join(dir, 'main.ts'), MAIN.replace('__API__', base))
    writeFileSync(join(dir, 'pay.ts'), clientSource('22222222-2222-2222-2222-222222222222', base, 'stripe'))
    const bundle = await build({ entryPoints: [join(dir, 'main.ts')], bundle: true, write: false, format: 'iife', nodePaths: [join(process.cwd(), 'node_modules')], define: { 'process.env.NODE_ENV': '"production"' } })
    const js = bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
    const extras = formsSnippet('p1', base + '/api/app-forms')
    html = injectAnalytics(PAGE, { projectId: 'p1', publicPath: '/app/check' }).replace(/https:\/\/wyberai\.com/g, base).replace('</body>', () => `<script>${js}</script>${extras}</body>`)

    const puppeteer = (await import('puppeteer-core')).default
    browser = await puppeteer.launch({ executablePath: chrome, headless: true })
    page = await browser.newPage()
    page.on('pageerror', e => errors.push(String(e)))
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    await open()
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    web?.close()
    if (dir) rmSync(dir, { recursive: true, force: true })
  })

  it('counts the visit', async () => {
    expect((await arrived('/api/analytics/track'))?.body).toContain('"p1"')
  }, 30_000)

  it("signs up with Supabase's own library and reads data", async () => {
    await press('signup')
    expect(await said(), errors.join('\n')).toBe('signed in')
    await press('read')
    expect(await said()).toBe('rows 1')
  }, 60_000)

  it('is still signed in after the page is reloaded', async () => {
    await open()
    await press('who')
    expect(await said(), errors.join('\n')).toBe('session a@b.test')
  }, 60_000)

  it('opens the payment page in a new tab', async () => {
    const popup = new Promise<string>(resolve => browser.once('targetcreated', async t => { const p = await t.page(); await pause(1200); resolve(p?.url() ?? t.url()) }))
    await press('pay')
    expect(await said(), errors.join('\n')).toBe('payment opened')
    expect(await popup).toContain('/checkout-page')
  }, 60_000)

  it('passes a form entry on', async () => {
    await press('send')
    expect((await arrived('/api/app-forms'))?.body).toContain('Asha')
  }, 30_000)

  it('reports an error a visitor hits', async () => {
    await press('crash')
    expect((await arrived('/api/app-errors'))?.body).toContain('boom for the owner')
  }, 30_000)
})
