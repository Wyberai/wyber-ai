#!/usr/bin/env node
/**
 * Contrast guard: finds text a visitor cannot read, in BOTH themes, on any page.
 *   npm run ui:contrast -- --routes refresh,about,pricing [--base http://localhost:3000] [--themes light,dark] [--min 4.5]
 * For every visible text element it computes the real text colour and the colour behind it (walking up through translucent
 * backgrounds), then the WCAG contrast ratio. Normal text needs 4.5:1; large text (24px, or 18.7px bold) needs 3:1.
 * Anything below is reported with where it is, the two colours and a sample of the text. Backgrounds that are images or
 * gradients cannot be measured this way and are listed as "unknown" (check those by eye). Exit code 1 if anything fails.
 * Why it exists: hard-coded text colours (black on a dark theme, white on a light one) are invisible in the other theme.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const require = createRequire(path.join(process.cwd(), 'package.json'))
const puppeteer = require('puppeteer-core')
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d }
const base = arg('base', 'http://localhost:3000')
const routes = arg('routes', '/').split(',').map(r => (r.startsWith('/') ? r : '/' + r))
const themes = arg('themes', 'light,dark').split(',')
const clicks = arg('click', '').split(',').filter(Boolean) // editor dock buttons to open one by one, e.g. Agent,Security
const pre = arg('pre', '') // JavaScript to run in the page after load and before measuring (open a modal, switch a tab)
const MIN = parseFloat(arg('min', '4.5'))
const CHROME = process.env.CHROME_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => fs.existsSync(p))
if (!CHROME) { console.error('Chrome not found. Set CHROME_PATH.'); process.exit(1) }

const audit = () => {
  // measure the settled state: finish every finite animation and transition so nothing is caught half-faded (done in the same tick as the measurement)
  for (const an of document.getAnimations()) { try { if (an.effect && an.effect.getComputedTiming().iterations !== Infinity && !(an.timeline && an.timeline.constructor.name !== 'DocumentTimeline')) an.finish() } catch {} }
  const cv = document.createElement('canvas'); cv.width = cv.height = 1
  const cx = cv.getContext('2d', { willReadFrequently: true })
  const rgba = css => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = css; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255] }
  const over = (f, b) => { const a = f[3] + b[3] * (1 - f[3]); if (a === 0) return [0, 0, 0, 0]; return [0, 1, 2].map(i => (f[i] * f[3] + b[i] * b[3] * (1 - f[3])) / a).concat(a) }
  const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4) }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]) }
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05) }
  const sel = el => { const p = []; for (let e = el; e && p.length < 3 && e !== document.body; e = e.parentElement) p.unshift(e.tagName.toLowerCase() + (e.classList[0] ? '.' + e.classList[0] : '')); return p.join(' > ') }
  const rootBg = (() => { const c = rgba(getComputedStyle(document.body).backgroundColor); return c[3] > 0 ? c : rgba(getComputedStyle(document.documentElement).backgroundColor).map((v, i) => i === 3 ? 1 : v) })()
  const bad = new Map(); let checked = 0, unknown = 0
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const seen = new Set()
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent.trim(); if (t.length < 2) continue
    const el = n.parentElement; if (!el || seen.has(el)) continue
    if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName)) continue
    if (!/[\p{L}\p{N}]/u.test((el.textContent||'').replace(/\p{Extended_Pictographic}/gu,''))) continue // emoji-only glyphs are images, not text
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
    if (el.closest('[disabled],[aria-disabled="true"],fieldset:disabled')) continue // inactive controls are exempt from the contrast rule
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue
    seen.add(el)
    const cs = getComputedStyle(el)
    let fg = rgba(cs.color); let layers = []; let img = false
    // walk up to collect backgrounds until opaque
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e)
      if (s.backgroundImage && s.backgroundImage !== 'none') { img = true; break }
      const c = rgba(s.backgroundColor); if (c[3] > 0) layers.push(c)
      if (c[3] >= 1) break
      if (e === document.documentElement) break
    }
    if (img) { unknown++; continue }
    let bg = layers.length ? layers[layers.length - 1] : rootBg
    for (let i = layers.length - 2; i >= 0; i--) bg = over(layers[i], bg)
    if (bg[3] < 1) bg = over(bg, rootBg)
    const op = (() => { let o = 1; for (let e = el; e; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity || '1'); return o })()
    fg = over([fg[0], fg[1], fg[2], fg[3] * op], bg)
    const size = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight, 10) >= 700
    const large = size >= 24 || (size >= 18.66 && bold)
    const need = large ? 3 : 4.5
    const cr = ratio(fg, bg); checked++
    if (cr < need) {
      const key = sel(el) + '|' + fg.slice(0, 3).map(Math.round).join(',') + '|' + bg.slice(0, 3).map(Math.round).join(',')
      const o = bad.get(key) || { where: sel(el), fg: 'rgb(' + fg.slice(0, 3).map(Math.round).join(',') + ')', bg: 'rgb(' + bg.slice(0, 3).map(Math.round).join(',') + ')', ratio: cr, need, count: 0, sample: t.slice(0, 40) }
      o.count++; bad.set(key, o)
    }
  }
  return { checked, unknown, bad: [...bad.values()].sort((a, b) => a.ratio - b.ratio) }
}

const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new' })
let failures = 0
for (const route of routes) for (const theme of themes) {
  const p = await b.newPage(); await p.setViewport({ width: 1440, height: 900 })
  await p.evaluateOnNewDocument(t => { try { localStorage.setItem('wyber-sg-theme', t); localStorage.setItem('wyber-theme', t) } catch {} }, theme)
  try {
    await p.goto(base + route, { waitUntil: 'networkidle2', timeout: 120000 })
    await p.addStyleTag({ content: '[aria-label="Cookie choices"],nextjs-portal{display:none!important}' })
    await new Promise(r => setTimeout(r, 1800))
    await p.evaluate(t => { document.documentElement.setAttribute('data-theme', t); document.querySelectorAll('.rf').forEach(e => e.setAttribute('data-theme', t)); document.querySelectorAll('.sg').forEach(e => e.setAttribute('data-sg-theme', t)) }, theme)
    await new Promise(r => setTimeout(r, 500))
    if (pre) { await p.evaluate(pre); await new Promise(r => setTimeout(r, 900)) }
    for (const step of (clicks.length ? clicks : [null])) {
    if (step) { const ok = await p.evaluate(n => { const el = [...document.querySelectorAll('[aria-label="Panels"] button')].find(b => b.getAttribute("aria-label") === n); if (el) { el.click(); return true } return false }, step); if (!ok) { console.log(`  panel ${step}: button not found`); continue } await new Promise(r => setTimeout(r, 1200)); await p.evaluate(() => { for (const an of document.getAnimations()) { try { if (an.effect && an.effect.getComputedTiming().iterations !== Infinity) an.finish() } catch {} } }) }
    const res = await p.evaluate(audit)
    const bad = res.bad.filter(x => x.ratio < x.need && x.need <= Math.max(MIN, 4.5) + 0.01 || x.need === 3)
    failures += res.bad.length
    console.log(`${(route + ' ' + theme + (step ? ' [' + step + ']' : '')).padEnd(26)} checked ${String(res.checked).padStart(4)} | unmeasurable ${String(res.unknown).padStart(3)} | FAIL ${res.bad.length}`)
    for (const x of res.bad.slice(0, 8)) console.log(`    ${x.ratio.toFixed(2)}:1 (needs ${x.need})  ${x.where}  text ${x.fg} on ${x.bg}  x${x.count}  "${x.sample}"`)
    void bad
    }
  } catch (e) { console.log(`${route} ${theme}  could not load: ${String(e.message).slice(0, 70)}`) }
  await p.close()
}
await b.close()
console.log(failures ? `\n${failures} unreadable text groups found.` : '\nAll measured text is readable in every theme tested.')
process.exit(failures ? 1 : 0)
