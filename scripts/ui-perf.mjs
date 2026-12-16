#!/usr/bin/env node
/**
 * Layout-shift and long-task check while scrolling a whole page. Run: npm run ui:perf -- --path refresh [--base http://localhost:3000]  (a leading slash is optional; Git Bash rewrites one)
 * This is the check that catches an animation that forces layout (animating width, height, top or left): CLS jumps. Pass: CLS under 0.1
 * after a full scroll. Long tasks and frame gaps are reported but depend heavily on the machine (and are pessimistic under software
 * rendering or the dev server); judge those on a real GPU against a production build.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const require = createRequire(path.join(process.cwd(), 'package.json'))
const puppeteer = require('puppeteer-core')
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d }
const base = arg('base', 'http://localhost:3000')
let route = arg('path', '/'); if (!route.startsWith('/')) route = '/' + route // on Git Bash write the path without the leading slash: refresh
const CHROME = process.env.CHROME_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => fs.existsSync(p))
if (!CHROME) { console.error('Chrome not found. Set CHROME_PATH.'); process.exit(1) }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new' })
const p = await b.newPage(); await p.setViewport({ width: 1440, height: 900 })
await p.evaluateOnNewDocument(() => {
  window.__m = { cls: 0, lcp: 0, long: 0, longMs: 0 }
  new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value }).observe({ type: 'layout-shift', buffered: true })
  new PerformanceObserver(l => { window.__m.lcp = l.getEntries().pop().startTime }).observe({ type: 'largest-contentful-paint', buffered: true })
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) { window.__m.long++; window.__m.longMs += e.duration } }).observe({ type: 'longtask', buffered: true }) } catch {}
})
await p.goto(base + route, { waitUntil: 'networkidle2', timeout: 120000 })
await p.addStyleTag({ content: 'html{scroll-behavior:auto!important}' })
await new Promise(r => setTimeout(r, 2500))
const load = await p.evaluate(() => ({ ...window.__m }))
const res = await p.evaluate(async () => {
  const H = document.documentElement.scrollHeight - innerHeight; const gaps = []; let last = performance.now()
  for (let i = 0; i <= 120; i++) { scrollTo(0, H * i / 120); await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(r)); const n = performance.now(); gaps.push(n - last); last = n }
  gaps.sort((a, b) => a - b); return { median: Math.round(gaps[gaps.length >> 1]), p95: Math.round(gaps[Math.floor(gaps.length * .95)]), m: { ...window.__m } }
})
await b.close()
const ok = res.m.cls < 0.1
console.log(`${route}  CLS at load ${load.cls.toFixed(3)}, after full scroll ${res.m.cls.toFixed(3)}  ${ok ? 'PASS' : 'FAIL (an animation is probably forcing layout)'}`)
console.log(`LCP ${Math.round(load.lcp)}ms | long tasks ${res.m.long} (${Math.round(res.m.longMs)}ms) | frame gap median ${res.median}ms, p95 ${res.p95}ms`)
process.exit(ok ? 0 : 1)
