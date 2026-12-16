#!/usr/bin/env node
/**
 * Visual regression for monthly UI changes.
 *   npm run ui:snap -- --label before                  take a set of screenshots into ui-snapshots/before/
 *   npm run ui:snap -- --label after --against before  take another set and report what changed against "before"
 *   add --skin 2027-01-preview to preview a skin;  --base http://localhost:3050 to point at another server
 *   --routes /refresh,/about  to pick pages;  --quick  for one size and one theme (a fast check)
 * Settings: scripts/ui-snap.config.json. Changed pixels above 0.3% of a shot are flagged and a side-by-side diff image is saved.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const require = createRequire(path.join(root, 'package.json'))
const puppeteer = require('puppeteer-core'), sharp = require('sharp')
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d }
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'scripts/ui-snap.config.json'), 'utf8'))
const label = arg('label', 'snap'), against = arg('against'), skin = arg('skin'), base = arg('base', cfg.base)
if (arg('routes')) cfg.routes = arg('routes').split(',')
if (process.argv.includes('--quick')) { cfg.sizes = cfg.sizes.slice(0, 1); cfg.themes = cfg.themes.slice(0, 1) }
const CHROME = process.env.CHROME_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => fs.existsSync(p))
if (!CHROME) { console.error('Chrome not found. Set CHROME_PATH.'); process.exit(1) }
const dir = p => path.join(root, 'ui-snapshots', p)
const slug = (r, w, t) => `${r === '/' ? 'home' : r.slice(1).replace(/\//g, '_')}__${w}__${t}.png`

fs.rmSync(dir(label), { recursive: true, force: true }); fs.mkdirSync(dir(label), { recursive: true })
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new' })
let n = 0
for (const r of cfg.routes) for (const [w, h] of cfg.sizes) for (const t of cfg.themes) {
  const p = await b.newPage(); await p.setViewport({ width: w, height: h })
  await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  await p.evaluateOnNewDocument(th => { try { localStorage.setItem('wyber-sg-theme', th) } catch {} }, t)
  try {
    await p.goto(base + r + (skin ? (r.includes('?') ? '&' : '?') + 'skin=' + skin : ''), { waitUntil: 'networkidle2', timeout: 120000 })
    await p.addStyleTag({ content: 'iframe,canvas.rf-ink,nextjs-portal,[aria-label="Cookie choices"],[aria-label="Chat with WyberAi"]{display:none!important}iframe{visibility:hidden!important}html{scroll-behavior:auto!important}*,*::before,*::after{caret-color:transparent!important}' })
    await p.waitForFunction(s => !s || document.querySelector('.rf')?.dataset.skin === s, { timeout: 15000 }, skin).catch(() => {})
    await new Promise(r => setTimeout(r, 1500))
    const H = Math.min(cfg.maxHeight, await p.evaluate(() => document.documentElement.scrollHeight))
    await p.setViewport({ width: w, height: H }); await new Promise(r => setTimeout(r, 400))
    await p.screenshot({ path: path.join(dir(label), slug(r, w, t)) }); n++
  } catch (e) { console.error('FAILED', r, w, t, String(e.message).slice(0, 80)) }
  await p.close()
}
await b.close(); console.log(`saved ${n} screenshots to ui-snapshots/${label}/`)

if (against) {
  const rows = []
  fs.mkdirSync(dir(`${label}-vs-${against}`), { recursive: true })
  for (const f of fs.readdirSync(dir(label))) {
    const other = path.join(dir(against), f); if (!fs.existsSync(other)) { rows.push([f, 'new (no baseline)', 100]); continue }
    const A = sharp(path.join(dir(label), f)), B = sharp(other); const [ma, mb] = await Promise.all([A.metadata(), B.metadata()])
    if (ma.width !== mb.width || ma.height !== mb.height) { rows.push([f, `size ${mb.width}x${mb.height} -> ${ma.width}x${ma.height}`, 100]); continue }
    const [ra, rb] = await Promise.all([A.ensureAlpha().raw().toBuffer(), B.ensureAlpha().raw().toBuffer()])
    let diff = 0; const mask = Buffer.alloc(ra.length)
    for (let i = 0; i < ra.length; i += 4) {
      const d = Math.max(Math.abs(ra[i] - rb[i]), Math.abs(ra[i + 1] - rb[i + 1]), Math.abs(ra[i + 2] - rb[i + 2]))
      if (d > 8) { diff++; mask[i] = 255; mask[i + 1] = 40; mask[i + 2] = 40; mask[i + 3] = 255 } else { mask[i] = ra[i] * .35 + 165; mask[i + 1] = ra[i + 1] * .35 + 165; mask[i + 2] = ra[i + 2] * .35 + 165; mask[i + 3] = 255 }
    }
    const pct = (diff / (ra.length / 4)) * 100
    if (pct > 0.3) await sharp(mask, { raw: { width: ma.width, height: ma.height, channels: 4 } }).png().toFile(path.join(dir(`${label}-vs-${against}`), f))
    rows.push([f, `${pct.toFixed(2)}% pixels changed`, pct])
  }
  rows.sort((x, y) => y[2] - x[2])
  console.log(`\nchanges in "${label}" against "${against}":`)
  for (const [f, m, pct] of rows) console.log(`${pct > 0.3 ? 'CHANGED' : 'same   '}  ${f.padEnd(40)} ${m}`)
  console.log(`\ndiff images (red = changed) are in ui-snapshots/${label}-vs-${against}/`)
}
