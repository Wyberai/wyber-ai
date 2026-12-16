#!/usr/bin/env node
/**
 * Monthly "what is new" report for the UI stack. Run: npm run ui:watch   (add -- --write to save it under docs/ui-monthly/reports/)
 *  1. packages: what we have installed against the registry, and how far behind
 *  2. platform: which modern CSS/JS features THIS Chrome supports (so you know what you can adopt today)
 *  3. reading list: the release notes worth reading this month
 * It changes nothing. The routine that uses it is in docs/ui-monthly/README.md.
 */
import { execSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const require = createRequire(path.join(root, 'package.json'))
const WATCH = ['next', 'react', 'react-dom', 'typescript', 'tailwindcss', 'motion', 'framer-motion', 'three', '@react-three/fiber', '@react-three/drei', 'lucide-react', 'puppeteer-core']
const lines = []
const out = s => { lines.push(s); console.log(s) }

const installed = p => { try { return JSON.parse(fs.readFileSync(path.join(root, 'node_modules', p, 'package.json'), 'utf8')).version } catch { return null } }
const latest = p => { try { return execSync(`npm view ${p} version`, { stdio: ['ignore', 'pipe', 'ignore'], timeout: 30000 }).toString().trim() } catch { return null } }
const behind = (a, b) => { if (!a || !b) return ''; const [x, y] = [a, b].map(v => v.split('.').map(n => parseInt(n, 10))); return x[0] < y[0] ? 'MAJOR' : x[1] < y[1] ? 'minor' : x[2] < y[2] ? 'patch' : 'current' }

const d = new Date()
const month = d.toLocaleString('en-US', { month: 'long' }), mon = d.toLocaleString('en-US', { month: 'short' }).toLowerCase(), year = d.getFullYear()
out(`# UI watch, ${month} ${year}\n`)
out('## 1. Packages\n')
out('| package | installed | latest | behind |\n|---|---|---|---|')
for (const p of WATCH) { const i = installed(p), l = latest(p); if (i || l) out(`| ${p} | ${i ?? 'not installed'} | ${l ?? '?'} | ${behind(i, l)} |`) }

out('\n## 2. Platform features this Chrome supports\n')
const CHROME = process.env.CHROME_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => fs.existsSync(p))
if (!CHROME) out('Chrome not found. Set CHROME_PATH to run the feature probe.')
else {
  const puppeteer = require('puppeteer-core')
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new' })
  const p = await b.newPage(); await p.goto('about:blank')
  const r = await p.evaluate(() => {
    const S = (a, v) => { try { return v === undefined ? CSS.supports(a) : CSS.supports(a, v) } catch { return false } }
    return {
      'Chrome': navigator.userAgent.match(/Chrome\/([\d.]+)/)?.[1],
      'CSS scroll-driven animations (animation-timeline)': S('animation-timeline', 'view()'),
      'CSS scroll-triggered animations (timeline-trigger)': S('timeline-trigger', '--t view()'),
      'CSS anchor positioning': S('anchor-name', '--a'),
      'CSS contrast-color()': S('color', 'contrast-color(red)'),
      'CSS alpha()': S('color', 'alpha(from red / 0.5)'),
      'CSS text-fit': S('text-fit', 'grow'),
      'CSS flex-wrap: balance': S('flex-wrap', 'balance'),
      'CSS random()': S('width', 'random(10px, 50px)'),
      'CSS if()': S('width', 'if(style(--x: 1): 1px; else: 2px)'),
      'CSS sibling-index()': S('order', 'sibling-index()'),
      'CSS corner-shape': S('corner-shape', 'squircle'),
      'CSS border-shape': S('border-shape', 'circle()'),
      'CSS @container scroll-state': S('container-type', 'scroll-state'),
      'CSS field-sizing': S('field-sizing', 'content'),
      'CSS interpolate-size': S('interpolate-size', 'allow-keywords'),
      'CSS view-transition-class': S('view-transition-class', 'x'),
      'Element-scoped view transitions': typeof Element.prototype.startViewTransition === 'function',
      'Popover API': 'popover' in HTMLElement.prototype,
      'Interest invokers (interestfor)': 'interestForElement' in HTMLButtonElement.prototype,
      'WebGPU (needs a GPU or flags in headless)': !!navigator.gpu,
      'HTML-in-Canvas': 'drawElementImage' in CanvasRenderingContext2D.prototype || 'requestPaint' in HTMLCanvasElement.prototype,
      'Speculation rules': HTMLScriptElement.supports?.('speculationrules') === true,
      'Temporal': typeof Temporal !== 'undefined',
      'Iterator helpers (Iterator.concat)': typeof Iterator !== 'undefined' && typeof Iterator.concat === 'function',
      'Map.getOrInsert': typeof Map.prototype.getOrInsert === 'function',
      'Promise.try': typeof Promise.try === 'function',
    }
  })
  await b.close()
  out(`Chrome ${r.Chrome}\n`); out('| feature | supported |\n|---|---|')
  for (const [k, v] of Object.entries(r)) if (k !== 'Chrome') out(`| ${k} | ${v ? 'yes' : 'NO'} |`)
}

out('\n## 3. Reading list for this month\n')
for (const [t, u] of [
  ['web.dev: New to the web platform, ' + month, `https://web.dev/blog/web-platform-${String(d.getMonth() + 1).padStart(2, '0')}-${year}`],
  ['web.dev: Baseline monthly digest', `https://web.dev/blog/baseline-digest-${mon}-${year}`],
  ['Chrome release notes', 'https://developer.chrome.com/release-notes'],
  ['CSS Wrapped (published each December)', `https://chrome.dev/css-wrapped-${year}`],
  ['WebKit blog (Safari)', 'https://webkit.org/blog/'],
  ['Firefox release notes', 'https://www.firefox.com/en-US/firefox/releases/'],
  ['React blog', 'https://react.dev/blog'], ['Next.js blog', 'https://nextjs.org/blog'], ['TypeScript blog', 'https://devblogs.microsoft.com/typescript/'], ['Motion changelog', 'https://motion.dev/changelog'],
]) out(`- [${t}](${u})`)

if (process.argv.includes('--write')) {
  const f = path.join(root, 'docs/ui-monthly/reports', `${year}-${String(d.getMonth() + 1).padStart(2, '0')}.md`)
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, lines.join('\n') + '\n'); console.log('\nsaved', path.relative(root, f))
}
