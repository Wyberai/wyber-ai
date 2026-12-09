// @vitest-environment node
// The added sign-in, run in a real browser around a small app that saves to the browser the way generated apps do. Both as a normal page and
// inside the sandboxed frame published apps run in. Skipped unless LOCAL_CHROME_PATH points at Chrome.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { build } from 'esbuild'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createServer, type Server } from 'node:http'
import type { Browser, Page, Frame } from 'puppeteer-core'
import { loginKitFiles } from './install'
import { fakeSupabase } from './fake-supabase'
import { injectStorageShim, PUBLISHED_APP_SANDBOX } from '../published-app-sandbox'

const chrome = process.env.LOCAL_CHROME_PATH
const URL_ = 'https://abcdefghijklmnopqrst.supabase.co'

const APP = `import { useState } from 'react'
export default function App() {
  const [items, setItems] = useState<string[]>(() => JSON.parse(localStorage.getItem('items') || '[]'))
  const add = () => { const next = [...items, 'item ' + (items.length + 1)]; setItems(next); localStorage.setItem('items', JSON.stringify(next)) }
  return <main><h2 id="title">My list</h2><button id="add" onClick={add}>Add</button><ul>{items.map(i => <li key={i}>{i}</li>)}</ul></main>
}
`

describe.skipIf(!chrome)('sign-in in a real browser', () => {
  let browser: Browser
  let web: Server
  let base = ''
  let dir = ''
  let supabase: Awaited<ReturnType<typeof fakeSupabase>>
  const errors: string[] = []

  beforeAll(async () => {
    supabase = await fakeSupabase()
    const files = { 'src/App.tsx': APP, 'src/main.tsx': "import ReactDOM from 'react-dom/client';\nimport App from './App';\n\nReactDOM.createRoot(document.getElementById('root')!).render(<App />);\n" }
    const r = loginKitFiles(files, { url: URL_, key: 'sb_publishable_abcdefghijklmnop', name: 'List app' })
    if (!r.ok) throw new Error(r.reason)
    dir = mkdtempSync(join(tmpdir(), 'wyber-login-'))
    for (const [path, content] of Object.entries({ ...files, ...r.written })) { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), content) }
    const out = await build({ entryPoints: [join(dir, 'src/main.tsx')], bundle: true, write: false, outdir: join(dir, 'out'), jsx: 'automatic', nodePaths: [join(process.cwd(), 'node_modules')], define: { 'process.env.NODE_ENV': '"production"' } })
    const js = out.outputFiles.find(f => f.path.endsWith('.js'))!.text.replace(/<\/script/gi, '<\\/script')
    const css = out.outputFiles.find(f => f.path.endsWith('.css'))?.text ?? ''
    const html = `<!doctype html><html><head><style>${css}</style></head><body><div id="root"></div><script>${js}</script></body></html>`
    const framed = `<!doctype html><iframe style="width:900px;height:700px" sandbox="${PUBLISHED_APP_SANDBOX}" srcdoc="${injectStorageShim(html, {}).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></iframe>`
    web = createServer((req, res) => { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(req.url?.startsWith('/framed') ? framed : html) })
    await new Promise<void>(done => web.listen(0, '127.0.0.1', done))
    base = `http://127.0.0.1:${(web.address() as { port: number }).port}`
    const puppeteer = (await import('puppeteer-core')).default
    browser = await puppeteer.launch({ executablePath: chrome, headless: true })
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    web?.close()
    if (dir) rmSync(dir, { recursive: true, force: true })
  })

  const open = async (path: string): Promise<Page> => {
    const page = await (await browser.createBrowserContext()).newPage()
    page.on('pageerror', e => errors.push(String(e)))
    await page.setRequestInterception(true)
    page.on('request', async request => {
      if (!request.url().startsWith(URL_)) return request.continue()
      const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS' }
      if (request.method() === 'OPTIONS') return request.respond({ status: 204, headers: cors })
      const raw = request.headers()
      const response = await supabase.handle(request.url(), { method: request.method(), body: request.postData(), headers: raw.authorization ? { Authorization: raw.authorization } : {} })
      await request.respond({ status: response.status, headers: cors, contentType: 'application/json', body: await response.text() })
    })
    await page.goto(base + path)
    return page
  }
  const click = async (at: Page | Frame, label: string) => {
    await at.waitForFunction(text => [...document.querySelectorAll('button')].some(b => b.textContent === text), {}, label)
    await at.evaluate(text => [...document.querySelectorAll('button')].find(b => b.textContent === text)!.click(), label)
  }
  const sign = async (at: Page | Frame, email: string, create: boolean) => {
    if (create) await click(at, 'Create an account')
    await at.waitForSelector('input[type=email]')
    await at.type('input[type=email]', email)
    await at.type('input[type=password]', 'password123')
    await at.click('button[type=submit]')
  }
  const items = (at: Page | Frame) => at.$$eval('li', nodes => nodes.map(n => n.textContent))
  const saved = async (count: number) => { for (let i = 0; i < 60; i++) { const row = (await supabase.rows()).find(r => r.key === 'items'); if (row && JSON.parse(row.value).length === count) return true; await new Promise(r => setTimeout(r, 100)) } return false }

  it('locks the app, saves data to the account and shows it on another device', async () => {
    const first = await open('/')
    await first.waitForSelector('input[type=email]')
    expect(await first.$('#title')).toBeNull()
    await sign(first, 'asha@x.com', true)
    await click(first, 'Add')
    await click(first, 'Add')
    expect(await saved(2)).toBe(true)

    const second = await open('/')
    await sign(second, 'asha@x.com', false)
    await second.waitForSelector('li')
    expect(await items(second)).toEqual(['item 1', 'item 2'])

    // Signing out clears this device, and a different person starts empty.
    await click(second, 'Account')
    await click(second, 'Sign out')
    await sign(second, 'ravi@x.com', true)
    await second.waitForSelector('#add')
    expect(await items(second)).toEqual([])
    expect(await second.evaluate(() => localStorage.getItem('items'))).toBeNull()
    expect(errors).toEqual([])
  }, 90_000)

  it('shows a wrong password plainly', async () => {
    const page = await open('/')
    await sign(page, 'asha@x.com', false) // right password first, to be sure the form works
    await page.waitForSelector('#add')
    const other = await open('/')
    await other.waitForSelector('input[type=email]')
    await other.type('input[type=email]', 'asha@x.com')
    await other.type('input[type=password]', 'wrong-password')
    await other.click('button[type=submit]')
    await other.waitForSelector('[role=alert]')
    expect(await other.$eval('[role=alert]', n => n.textContent)).toBe('Invalid login credentials')
  }, 60_000)

  it('works inside the sandboxed frame that published apps run in', async () => {
    const page = await open('/framed')
    const frame = (await (await page.waitForSelector('iframe'))!.contentFrame())!
    await sign(frame, 'asha@x.com', false)
    await frame.waitForSelector('li')
    expect(await items(frame)).toEqual(['item 1', 'item 2'])
    await click(frame, 'Add')
    expect(await saved(3)).toBe(true)
    expect(errors).toEqual([])
  }, 60_000)
})
