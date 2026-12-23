// Test harness: a temporary database, signed-in calls, and a real browser pass.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

export async function harness(build, options = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'app-test-'))
  const app = build({ dataDir, port: 0, ...options })
  const base = `http://127.0.0.1:${await app.listen()}`
  const h = { app, base, cookie: '', passed: 0, failed: 0 }
  h.call = async (path, method = 'GET', body, headers = {}) => {
    const res = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(h.cookie ? { cookie: h.cookie } : {}), ...headers }, body: body && JSON.stringify(body) })
    return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie')?.split(';')[0] }
  }
  // Most checks want the answer and expect success.
  h.ok = async (...args) => { const r = await h.call(...args); assert.equal(r.status, 200, `${args[1] ?? 'GET'} ${args[0]}: ${r.body?.error}`); return r.body }
  h.refused = async (status, ...args) => assert.equal((await h.call(...args)).status, status, `${args[1] ?? 'GET'} ${args[0]}`)
  h.test = async (name, fn) => { try { await fn(); h.passed++ } catch (e) { h.failed++; process.exitCode = 1; console.log('FAILED:', name, '\n ', e.message) } }
  h.owner = () => h.test('owner setup and sign-in wall', async () => {
    await h.refused(401, '/api/settings')
    const r = await h.call('/api/setup', 'POST', { name: 'Owner', email: 'owner@example.test', password: 'long-enough-1' })
    assert.equal(r.status, 200); h.cookie = r.cookie
    await h.refused(409, '/api/setup', 'POST', { name: 'X', email: 'x@example.test', password: 'long-enough-1' })
  })
  h.staff = async () => {
    await h.ok('/api/people', 'POST', { name: 'Sam Staff', email: 'sam@example.test', password: 'long-enough-2' })
    return (await h.call('/api/login', 'POST', { email: 'sam@example.test', password: 'long-enough-2' }, { cookie: '' })).cookie
  }
  h.mcp = async () => {
    const { key } = await h.ok('/api/keys', 'POST', { label: 'test' })
    return async (name, args) => (await h.call('/mcp', 'POST', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { authorization: 'Bearer ' + key, cookie: '' })).body.result
  }

  // Visits each screen as the owner, then checks phone width. Any script error
  // or failed request fails the check.
  h.screens = (screens, { publicPages = [], extra, start = '/' } = {}) => h.test('screens, desktop and phone', async () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
    const puppeteer = createRequire(join(root, 'package.json'))('puppeteer-core')
    const browser = await puppeteer.launch({ executablePath: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync), headless: true })
    try {
      const page = await browser.newPage()
      const problems = []
      page.on('pageerror', (e) => problems.push(e.message))
      page.on('console', (m) => m.type() === 'error' && !m.text().includes('Failed to load resource') && problems.push(m.text()))
      page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`))
      await page.setViewport({ width: 1280, height: 860 })
      const has = (text) => page.waitForFunction((t) => document.body.innerText.toLowerCase().includes(t.toLowerCase()), { timeout: 8000 }, text).catch(() => { throw new Error('never showed: ' + text) })
      const click = async (text, scope = 'button') => {
        await page.waitForFunction((t, s) => [...document.querySelectorAll(s)].some((e) => e.textContent.trim().startsWith(t)), { timeout: 8000 }, text, scope).catch(() => { throw new Error('no button: ' + text) })
        await page.evaluate((t, s) => [...document.querySelectorAll(s)].find((e) => e.textContent.trim().startsWith(t)).click(), text, scope)
        await new Promise((r) => setTimeout(r, 350))
      }
      const shots = process.argv[2]
      const shot = (name) => shots && page.screenshot({ path: join(shots, name + '.jpg'), type: 'jpeg', quality: 65 })
      const [name, value] = h.cookie.split('=')
      await page.setCookie({ name, value, url: base })
      await page.goto(base + start, { waitUntil: 'networkidle0' })
      for (const [label, expect] of screens) { await click(label, 'nav button'); await has(expect); await shot(`${h.app.name}-${label.toLowerCase().replaceAll(' ', '-')}`) }
      if (extra) await extra({ page, click, has, shot })
      await page.setViewport({ width: 390, height: 800, isMobile: true, hasTouch: true })
      for (const url of ['/', ...publicPages]) {
        await page.goto(base + url, { waitUntil: 'networkidle0' })
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        assert.ok(wide <= 2, `${url} scrolls sideways by ${wide}px on a phone`)
      }
      assert.deepEqual(problems, [])
    } finally { await browser.close() }
  })

  h.done = async () => {
    app.server.closeAllConnections()
    await app.close()
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
    console.log(`${app.name}: ${h.passed} checks passed${h.failed ? `, ${h.failed} failed` : ''}`)
  }
  return h
}
