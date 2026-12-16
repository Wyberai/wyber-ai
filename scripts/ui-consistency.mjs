#!/usr/bin/env node
/**
 * Consistency guard: every page must look like the same product. For each route it reads the real computed styles of the logo,
 * the first headline, the body text, the header and the footer, then prints one line per page and flags outliers against the
 * homepage's values.   node scripts/ui-consistency.mjs --routes /,/about,/docs [--base http://localhost:3050] [--theme light]
 */
import { createRequire } from 'node:module'
import path from 'node:path'
const require = createRequire(path.join(process.cwd(), 'package.json'))
const puppeteer = require('puppeteer-core')
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d }
const base = arg('base', 'http://localhost:3050')
const routes = arg('routes', '/').split(',').map(r => (r.startsWith('/') ? r : '/' + r))
const theme = arg('theme', 'dark')
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const first = f => (f || '').split(',')[0].replace(/["']/g, '').trim()
const probe = () => {
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
  const st = el => { if (!el) return null; const s = getComputedStyle(el); return { fam: s.fontFamily, w: s.fontWeight, ls: s.letterSpacing, size: s.fontSize, color: s.color } }
  // logo: smallest visible element whose own text is "WyberAi" (or Wyber + Ai spans), inside a link/header
  let logo = null
  for (const el of document.querySelectorAll('a, span, b, div')) {
    if (!vis(el)) continue
    const t = (el.textContent || '').replace(/\s+/g, '')
    if ((t === 'WyberAi' || t === 'WyberAI') && el.children.length <= 2 && !el.querySelector('svg')) { const r = el.getBoundingClientRect(); if (r.top < 140) { logo = el; break } }
  }
  const h1 = [...document.querySelectorAll('h1')].find(vis)
  const p = [...document.querySelectorAll('main p, p')].find(e => vis(e) && e.textContent.trim().length > 40)
  const header = document.querySelector('header, nav')
  const footer = document.querySelector('footer')
  const mark = logo && (logo.closest('a, div')?.querySelector('svg rect'))
  return { logo: st(logo), logoMark: mark ? mark.getAttribute('fill') : null, h1: st(h1), p: st(p), body: st(document.body), header: header ? Math.round(header.getBoundingClientRect().height) : null, footer: !!footer, title: document.title.slice(0, 40) }
}
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new' })
const rows = []
for (const route of routes) {
  const p = await b.newPage(); await p.setViewport({ width: 1440, height: 900 })
  await p.evaluateOnNewDocument(t => { try { localStorage.setItem('wyber-sg-theme', t); localStorage.setItem('wyber-theme', t) } catch {} }, theme)
  try {
    await p.goto(base + route, { waitUntil: 'networkidle2', timeout: 120000 })
    await p.addStyleTag({ content: '[aria-label="Cookie choices"],nextjs-portal{display:none!important}' })
    await new Promise(r => setTimeout(r, 1500))
    const r = await p.evaluate(probe); const fin = p.url().replace(base, '')
    rows.push({ route, fin, ...r })
  } catch (e) { rows.push({ route, err: String(e.message).slice(0, 60) }) }
  await p.close()
}
await b.close()
const ref = rows.find(r => r.route === '/') || rows[0]
const sig = r => r.logo ? `${first(r.logo.fam)}/${r.logo.w}` : '—'
console.log('route'.padEnd(34), 'logo font/weight'.padEnd(26), 'h1 font/weight'.padEnd(28), 'body font'.padEnd(18), 'hdr', 'ftr', 'notes')
for (const r of rows) {
  if (r.err) { console.log(r.route.padEnd(34), 'ERR', r.err); continue }
  const notes = []
  if (r.fin !== r.route && r.fin.split('?')[0] !== r.route) notes.push('redirected→' + r.fin.slice(0, 20))
  if (!r.logo) notes.push('NO LOGO')
  else if (ref.logo && (first(r.logo.fam) !== first(ref.logo.fam) || r.logo.w !== ref.logo.w)) notes.push('LOGO FONT')
  if (r.h1 && !/Bricolage/.test(r.h1.fam)) notes.push('H1 FONT')
  if (r.p && !/Instrument/.test(r.p.fam)) notes.push('BODY FONT')
  if (!r.footer) notes.push('no footer')
  console.log(r.route.padEnd(34), sig(r).padEnd(26), (r.h1 ? first(r.h1.fam) + '/' + r.h1.w : '—').padEnd(28), (r.p ? first(r.p.fam) : '—').padEnd(18), String(r.header ?? '—').padEnd(4), r.footer ? 'y' : 'n', ' ', notes.join(', '))
}
