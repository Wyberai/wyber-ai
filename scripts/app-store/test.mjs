// Opens every preview in a real browser at desktop and phone width, uses it,
// takes screenshots and records what failed.   node scripts/app-store/test.mjs [slug...]
import { readFileSync, writeFileSync, mkdirSync, createReadStream, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, basename } from 'node:path'
import { createRequire } from 'node:module'
import http from 'node:http'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const require = createRequire(join(root, 'package.json'))
const puppeteer = require('puppeteer-core')
const out = join(root, 'public/app-previews')
const shots = join(out, 'shots')
mkdirSync(shots, { recursive: true })
const all = JSON.parse(readFileSync(join(root, 'src/lib/app-store/catalog.generated.json'), 'utf8'))
const only = process.argv.slice(2)
const specs = only.length ? all.filter((s) => only.includes(s.slug)) : all

const server = http.createServer((req, res) => {
  const file = join(out, basename(new URL(req.url, 'http://x').pathname))
  if (!existsSync(file)) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'content-type': file.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' })
  createReadStream(file).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}/`

const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)
const browser = await puppeteer.launch({ executablePath: chrome, headless: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function check(page, spec) {
  const problems = []
  const onError = (e) => problems.push('error: ' + String(e.message || e).slice(0, 160))
  const onConsole = (m) => m.type() === 'error' && !/fonts\.g|Failed to load resource/.test(m.text()) && problems.push('console: ' + m.text().slice(0, 160))
  page.on('pageerror', onError)
  page.on('console', onConsole)
  for (const [label, width, height] of spec.kind === 'mobile' ? [['phone', 390, 800]] : [['desk', 1280, 800], ['phone', 390, 800]]) {
    await page.setViewport({ width, height })
    await page.goto(base + spec.slug + '.html', { waitUntil: 'load' })
    await page.evaluate(() => localStorage.clear())
    await page.reload({ waitUntil: 'load' })
    await wait(1300)
    const state = await page.evaluate(() => ({ text: document.body.innerText.length, wide: document.documentElement.scrollWidth - window.innerWidth, cut: [...document.querySelectorAll('button,input,h1,h2,h3,p')].filter((e) => { const r = e.getBoundingClientRect(); if (!r.width || r.right <= window.innerWidth + 14) return false; for (let n = e.parentElement; n && !n.classList.contains('page'); n = n.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(n).overflowX) || n.classList.contains('drawer')) return false; return true }).length, bad: /undefined|NaN|\[object/.test(document.body.innerText) }))
    if (state.text < 80) problems.push(label + ': page is nearly empty')
    if (state.wide > 2) problems.push(`${label}: scrolls sideways by ${state.wide}px`)
    if (state.cut) problems.push(`${label}: ${state.cut} things cut off at the right edge`)
    if (state.bad) problems.push(label + ': shows undefined or NaN')
    if (label === 'desk' || spec.kind === 'mobile') await page.screenshot({ path: join(shots, spec.slug + '.jpg'), type: 'jpeg', quality: 55 })
    // Press every button once; anything that throws is recorded above.
    const n = await page.evaluate(() => document.querySelectorAll('button').length)
    for (let i = 0; i < Math.min(n, 14); i++) {
      await page.evaluate((i) => { const b = document.querySelectorAll('button')[i]; if (b && !/export|import/i.test(b.textContent)) b.click() }, i)
      await wait(60)
    }
    const alive = await page.evaluate(() => document.getElementById('root').children.length > 0)
    if (!alive) problems.push(label + ': blank after pressing buttons')
  }
  page.off('pageerror', onError)
  page.off('console', onConsole)
  return [...new Set(problems)]
}

const results = {}
const queue = [...specs]
await Promise.all(Array.from({ length: 4 }, async () => {
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  while (queue.length) {
    const spec = queue.shift()
    try { results[spec.slug] = await check(page, spec) } catch (e) { results[spec.slug] = ['did not finish: ' + e.message.slice(0, 160)] }
  }
  await context.close()
}))
await browser.close()
server.close()

const file = join(out, 'results.json')
const merged = { ...(only.length && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}), ...results }
writeFileSync(file, JSON.stringify(merged))
const failed = Object.entries(results).filter(([, p]) => p.length)
console.log(`${specs.length - failed.length} passed, ${failed.length} failed`)
for (const [slug, p] of failed.slice(0, 25)) console.log(slug, '|', p.slice(0, 3).join(' ; '))
