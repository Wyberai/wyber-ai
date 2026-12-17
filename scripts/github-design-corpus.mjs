#!/usr/bin/env node
// GitHub design corpus — collects public, licensed, design-forward repos and extracts AGGREGATE FACTS
// (colour tokens, fonts, radius/spacing, component categories, layout patterns) for WyberAi's own
// design system. It never copies or stores component source code:
//   - only small config/style/theme files + package.json + the top of the README are fetched;
//   - layout files are read only to pull font names, and only the font names are cached;
//   - the repo file tree is reduced to file *names* before caching.
// Every HTTP response is cached on disk under .cache/github-design-corpus (git-ignored), so a re-run
// never re-fetches. Output goes to docs/github-design-corpus/ (corpus.jsonl, skipped.jsonl, summary.json).
//
// Usage:
//   node scripts/github-design-corpus.mjs [--max-candidates=3500] [--offline] [--limit=N]
// Auth: GITHUB_TOKEN env var, else `gh auth token`.

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = path.join(ROOT, '.cache', 'github-design-corpus')
const OUT = path.join(ROOT, 'docs', 'github-design-corpus')
const args = Object.fromEntries(process.argv.slice(2).map(a => {
  const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]
}))
const OFFLINE = !!args.offline
const MAX_CANDIDATES = Number(args['max-candidates'] || 100000) // collection is not capped by default: every query is read
const MAX_ANALYSE = Number(args['max-analyse'] || 5500) // analysis cap, applied round-robin across searches so no topic dominates
const MAX_PAGES = Number(args['max-pages'] || 3) // pages (100 repos each) per query, so every topic/keyword contributes
const LIMIT = args.limit ? Number(args.limit) : Infinity

let TOKEN = process.env.GITHUB_TOKEN || ''
if (!TOKEN && !OFFLINE) { try { TOKEN = execSync('gh auth token', { encoding: 'utf8' }).trim() } catch {} }
if (!TOKEN && !OFFLINE) { console.error('No GITHUB_TOKEN and `gh auth token` failed.'); process.exit(1) }

const stats = { network: 0, cacheHits: 0, offlineMisses: 0, retries: 0 }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const sha1 = s => crypto.createHash('sha1').update(s).digest('hex')

// ───────────────────────── HTTP with disk cache + rate limits ─────────────────────────
const rl = { core: { remaining: 5000, reset: 0 }, search: { remaining: 30, reset: 0 } }
let lastSearchAt = 0

async function waitForLimit(resource) {
  const s = rl[resource]
  if (s.remaining <= 2 && s.reset * 1000 > Date.now()) {
    const ms = s.reset * 1000 - Date.now() + 1500
    console.log(`  [rate] ${resource} exhausted; sleeping ${Math.round(ms / 1000)}s`)
    await sleep(ms)
  }
  if (resource === 'search') {
    const gap = 2300 - (Date.now() - lastSearchAt) // 30/min = 1 per 2s; keep a margin
    if (gap > 0) await sleep(gap)
    lastSearchAt = Date.now()
  }
}

function cachePath(kind, url) {
  const k = sha1(url)
  return path.join(CACHE, kind, k.slice(0, 2), k + '.json')
}

/** Fetch with cache. `derive(body)` runs BEFORE caching so heavy/source content is never stored. */
async function cached(kind, url, { api = false, resource = 'core', json = false, derive = null, maxChars = 80000 } = {}) {
  const file = cachePath(kind, url)
  if (fs.existsSync(file)) { stats.cacheHits++; return JSON.parse(fs.readFileSync(file, 'utf8')) }
  if (OFFLINE) { stats.offlineMisses++; return { status: 0, data: null, offline: true } }
  for (let attempt = 0; attempt < 7; attempt++) {
    if (api) await waitForLimit(resource)
    stats.network++
    let res
    try {
      res = await fetch(url, {
        headers: api
          ? { Authorization: `Bearer ${TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'design-corpus-research' }
          : { 'User-Agent': 'design-corpus-research' },
      })
    } catch (e) { stats.retries++; await sleep(2000 * (attempt + 1)); continue }
    if (api) {
      const res_ = res.headers.get('x-ratelimit-resource') === 'search' ? 'search' : 'core'
      const rem = res.headers.get('x-ratelimit-remaining'), rst = res.headers.get('x-ratelimit-reset')
      if (rem != null) rl[res_] = { remaining: Number(rem), reset: Number(rst) }
    }
    if (res.status === 403 || res.status === 429) {
      const ra = Number(res.headers.get('retry-after') || 0)
      const remaining = res.headers.get('x-ratelimit-remaining')
      if (ra || remaining === '0' || res.status === 429) {
        stats.retries++
        const reset = Number(res.headers.get('x-ratelimit-reset') || 0) * 1000
        const ms = ra ? ra * 1000 + 1000 : Math.max(reset - Date.now() + 1500, 30000)
        console.log(`  [rate] ${res.status} on ${kind}; sleeping ${Math.round(ms / 1000)}s`)
        await sleep(Math.min(ms, 3700000)); continue
      }
    }
    if (res.status >= 500) { stats.retries++; await sleep(2500 * (attempt + 1)); continue }
    let data = null
    if (res.status === 200) {
      if (json) data = await res.json()
      else data = (await res.text()).slice(0, maxChars)
      if (derive) data = derive(data)
    }
    const out = { status: res.status, data }
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(out))
    return out
  }
  return { status: -1, data: null } // not cached: transient failure, retried next run
}

// ───────────────────────── Phase 1: candidate collection ─────────────────────────
const TOPICS = [
  'design-system', 'tailwindcss', 'shadcn', 'shadcn-ui', 'ui-kit', 'ui-components', 'component-library',
  'landing-page', 'nextjs', 'react-native', 'expo', 'admin-dashboard', 'dashboard', 'saas', 'ecommerce',
  'portfolio', 'portfolio-website', 'restaurant', 'clinic', 'healthcare', 'law-firm', 'fintech', 'template',
  'website-template', 'startup', 'daisyui', 'radix-ui', 'framer-motion', 'nativewind', 'astro', 'sveltekit',
  'vue', 'chakra-ui', 'material-ui', 'design-tokens', 'dark-mode', 'real-estate', 'agency', 'hospital', 'crm',
]
const KEYWORDS = [
  'dental clinic website', 'law firm website', 'restaurant website', 'ecommerce storefront',
  'fintech dashboard', 'portfolio template', 'saas landing page', 'hospital website', 'real estate website',
  'agency website template', 'banking app ui', 'food delivery app', 'booking app ui', 'medical app ui',
]
const BANDS = [['20..49'], ['50..199'], ['200..999'], ['1000..*']]

function searchUrl(q, page) {
  return `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=100&page=${page}`
}

async function collectCandidates() {
  const seen = new Map()
  const queries = []
  for (const t of TOPICS) for (const [b] of BANDS) queries.push({ label: `topic:${t}`, q: `topic:${t} stars:${b} pushed:>2022-01-01 fork:false archived:false` })
  for (const k of KEYWORDS) for (const [b] of BANDS) queries.push({ label: `kw:${k}`, q: `${k} in:name,description,readme stars:${b} pushed:>2022-01-01 fork:false archived:false` })
  let qn = 0
  for (const { label, q } of queries) {
    qn++
    for (let page = 1; page <= MAX_PAGES; page++) {
      const r = await cached('search', searchUrl(q, page), { api: true, resource: 'search', json: true,
        derive: b => ({ total_count: b.total_count, items: b.items.map(i => ({
          full_name: i.full_name, stars: i.stargazers_count, license: i.license ? i.license.spdx_id : null,
          default_branch: i.default_branch, description: (i.description || '').slice(0, 300),
          topics: i.topics || [], language: i.language, pushed_at: i.pushed_at, size: i.size })) }) })
      if (r.status !== 200 || !r.data) { if (r.status !== 0) console.log(`  search failed status=${r.status} q#${qn} p${page}`); break }
      for (const it of r.data.items) {
        const e = seen.get(it.full_name)
        if (!e) seen.set(it.full_name, { ...it, sources: [label] })
        else if (!e.sources.includes(label)) e.sources.push(label)
      }
      if (r.data.items.length < 100) break
      if (seen.size >= MAX_CANDIDATES) break
    }
    if (qn % 10 === 0) console.log(`[collect] ${qn}/${queries.length} queries, ${seen.size} distinct repos`)
    if (seen.size >= MAX_CANDIDATES) break
  }
  console.log(`[collect] done: ${seen.size} distinct candidate repos from ${qn} queries`)
  return [...seen.values()]
}

// ───────────────────────── Licence policy ─────────────────────────
const BARRED = /^(NOASSERTION|OTHER|BUSL-1\.1|Elastic-2\.0|SSPL-1\.0|CC-BY-NC.*|CC-BY-ND.*|PolyForm-.*|Commons-Clause.*)$/i
function licenceVerdict(spdx) {
  if (!spdx) return 'no licence declared'
  if (BARRED.test(spdx)) return `licence not clearly permissive for analysis (${spdx})`
  return null
}

// ───────────────────────── Tree → small derived summary ─────────────────────────
const SKIP_DIR = /(^|\/)(node_modules|dist|build|\.next|vendor|coverage|\.git|public\/assets|__tests__|test|tests|e2e|cypress)\//i
const COMP_EXT = /\.(tsx|jsx|vue|svelte|astro)$/i
const COMP_DIR = /(^|\/)(components?|ui|sections?|screens?|layouts?|blocks?|widgets?|views?)\//i

function deriveTree(body) {
  const paths = [], compNames = [], flags = {}
  let blobs = 0
  for (const e of body.tree || []) {
    if (e.type !== 'blob') continue
    blobs++
    const p = e.path
    if (SKIP_DIR.test(p + '')) continue
    if (/\(tabs\)|\/tabs\/_layout|bottom-?tabs?/i.test(p)) flags.tabs = true
    if (/\(drawer\)|drawer/i.test(p) && /(layout|navigator|drawer)/i.test(p)) flags.drawer = true
    if (/(^|\/)\.storybook\//.test(p)) flags.storybook = true
    if (/(^|\/)(src\/)?app\/layout\.(tsx|jsx|js|ts)$/.test(p)) flags.appRouter = true
    if (/(^|\/)(src\/)?pages\/_app\.(tsx|jsx|js|ts)$/.test(p)) flags.pagesRouter = true
    if (/(^|\/)(app|screens)\/.*\.(tsx|jsx|ts|js)$/.test(p) && /(^|\/)app\.json$|expo/i.test(p)) flags.expo = true
    const depth = p.split('/').length
    const base = p.split('/').pop()
    const rel = (
      /^package\.json$/.test(base) && depth <= 3 ||
      /^tailwind\.config\.(js|ts|cjs|mjs)$/.test(base) && depth <= 4 ||
      /^components\.json$/.test(base) && depth <= 2 ||
      /\.(css|scss|pcss)$/i.test(base) && depth <= 5 && /(global|index|app|main|style|styles|theme|variables|tokens|base|tailwind)\.(css|scss|pcss)$/i.test(base) && !/\.min\./.test(base) ||
      /^(theme|tokens|colors?|colours?|palette|design-tokens|typography)\.(ts|js|json|tsx|mjs)$/i.test(base) && depth <= 5 ||
      /^readme(\.md)?$/i.test(base) && depth === 1 ||
      /(^|\/)(src\/)?app\/layout\.(tsx|jsx|js|ts)$/.test(p) && depth <= 3 ||
      /(^|\/)(src\/)?pages\/_(app|document)\.(tsx|jsx|js)$/.test(p) && depth <= 3)
    if (rel) paths.push([p, e.size || 0])
    if (COMP_EXT.test(p) && COMP_DIR.test(p) && compNames.length < 5000) {
      const parts = p.replace(COMP_EXT, '').split('/')
      let n = parts.pop(); if (/^index$/i.test(n)) n = parts.pop() || n
      compNames.push(n.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase().replace(/[_\s]+/g, '-'))
    }
  }
  return { blobs, truncated: !!body.truncated, paths, compNames, flags }
}

const first = (arr, n) => arr.slice(0, n)
const byDepth = (a, b) => a[0].split('/').length - b[0].split('/').length || a[0].length - b[0].length

function pickFiles(tree) {
  const P = tree.paths.filter(([, size]) => size <= 200000)
  const m = re => P.filter(([p]) => re.test(p.split('/').pop())).sort(byDepth)
  return {
    pkg: first(m(/^package\.json$/), 3),
    tailwind: first(m(/^tailwind\.config\.(js|ts|cjs|mjs)$/), 2),
    components: first(m(/^components\.json$/), 1),
    css: first(m(/(global|index|app|main|style|styles|theme|variables|tokens|base|tailwind)\.(css|scss|pcss)$/i), 4),
    theme: first(m(/^(theme|tokens|colors?|colours?|palette|design-tokens|typography)\.(ts|js|json|tsx|mjs)$/i), 3),
    readme: first(P.filter(([p]) => /^readme(\.md)?$/i.test(p)), 1),
    layout: first(P.filter(([p]) => /(^|\/)(src\/)?app\/layout\.(tsx|jsx|js|ts)$|(^|\/)(src\/)?pages\/_(app|document)\.(tsx|jsx|js)$/.test(p)).sort(byDepth), 2),
  }
}

// ───────────────────────── Extraction (pure functions) ─────────────────────────
const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
const toHex = (r, g, b) => '#' + [r, g, b].map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('')
function hslToRgb(h, s, l) {
  s /= 100; l /= 100
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l)
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return [f(0) * 255, f(8) * 255, f(4) * 255]
}
function hexToHsl(hex) {
  let h = hex.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join('')
  const r = parseInt(h.slice(0, 2), 16) / 255, g = parseInt(h.slice(2, 4), 16) / 255, b = parseInt(h.slice(4, 6), 16) / 255
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2
  let hh = 0, s = 0
  if (mx !== mn) {
    const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn)
    hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
    hh *= 60
  }
  return { h: hh, s: s * 100, l: l * 100 }
}
function normHex(h) { h = h.toLowerCase(); return h.length === 4 ? '#' + h.slice(1).split('').map(c => c + c).join('') : h }

/** Parse a CSS colour value into { hex?, oklch?, hsl } or null. */
function parseColour(v) {
  v = v.trim().replace(/!important$/, '').trim()
  let m
  if ((m = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})\b/i))) { const hex = normHex('#' + m[1]); return { hex, hsl: hexToHsl(hex) } }
  if ((m = v.match(/^(?:hsla?\()?\s*(-?[\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/i))) {
    const [r, g, b] = hslToRgb(+m[1], +m[2], +m[3]); return { hex: toHex(r, g, b), hsl: { h: ((+m[1] % 360) + 360) % 360, s: +m[2], l: +m[3] } }
  }
  if ((m = v.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i))) { const hex = toHex(+m[1], +m[2], +m[3]); return { hex, hsl: hexToHsl(hex) } }
  if ((m = v.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)/i))) {
    const L = m[2] ? +m[1] / 100 : +m[1], C = +m[3], H = +m[4]
    return { oklch: `oklch(${L.toFixed(2)} ${C.toFixed(2)} ${Math.round(H)})`, hsl: null, ok: { L, C, H } }
  }
  return null
}
function hueFamily(c) {
  if (!c) return null
  if (c.ok) {
    const { L, C, H } = c.ok
    if (C < 0.03 || (C < 0.08 && (L < 0.25 || L > 0.95))) return 'neutral'
    return H < 20 || H >= 350 ? 'red' : H < 60 ? 'orange' : H < 105 ? 'yellow' : H < 165 ? 'green' : H < 205 ? 'teal' : H < 265 ? 'blue' : H < 305 ? 'violet' : 'pink'
  }
  const { h, s, l } = c.hsl
  if (s < 12 || (s < 50 && (l < 18 || l > 92))) return 'neutral'
  return h < 15 || h >= 345 ? 'red' : h < 45 ? 'orange' : h < 70 ? 'yellow' : h < 165 ? 'green' : h < 195 ? 'teal' : h < 255 ? 'blue' : h < 290 ? 'violet' : 'pink'
}
const lightnessOf = c => c ? (c.ok ? c.ok.L * 100 : c.hsl.l) : null

const SYSTEM_FONTS = new Set(['system-ui', '-apple-system', 'blinkmacsystemfont', 'segoe ui', 'helvetica neue', 'helvetica', 'arial', 'apple color emoji',
  'segoe ui emoji', 'segoe ui symbol', 'noto color emoji', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded', 'sans-serif', 'serif', 'monospace',
  'cursive', 'fantasy', 'inherit', 'initial', 'unset', 'sf pro text', 'sf pro display', 'sf mono', 'menlo', 'monaco', 'consolas', 'courier new', 'courier',
  'times new roman', 'times', 'georgia', 'verdana', 'tahoma', 'trebuchet ms', 'liberation mono', 'dejavu sans mono', 'oxygen', 'ubuntu', 'cantarell',
  'fira sans', 'droid sans', 'roboto'])
// 'roboto' and the stack-fallback names above are dropped when they are only fallbacks; see firstFamily().
function cleanFamily(f) {
  f = f.trim().replace(/^['"]|['"]$/g, '').replace(/\s*!important$/, '').trim()
  if (!f || /var\(|\$|\{|\}|\(|\)|^\d/.test(f)) return null
  return f.length > 40 ? null : f
}
function firstFamily(decl, { allowSystemName = false } = {}) {
  const fams = decl.split(',').map(cleanFamily)
  const f = fams[0]
  if (!f) return null
  const low = f.toLowerCase()
  if (SYSTEM_FONTS.has(low)) {
    // A stack that starts with Roboto/Fira Sans etc. is a deliberate choice only when no system-ui fallback follows it.
    if (!allowSystemName && ['roboto', 'fira sans', 'ubuntu', 'oxygen', 'cantarell'].includes(low) && !fams.some(x => x && /system-ui|-apple-system|blinkmacsystemfont/i.test(x))) return f
    return null
  }
  return f
}
const titleCase = s => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())

function braceBlock(src, startIdx) { // src[startIdx] === '{'
  let depth = 0
  for (let i = startIdx; i < src.length; i++) {
    const c = src[i]
    if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) return src.slice(startIdx, i + 1) }
  }
  return src.slice(startIdx)
}
function topLevelKeys(block) {
  const keys = []; let depth = 0
  const re = /([{}])|(?:^|[\s,{])['"]?([A-Za-z_][\w-]*|\d[\w.]*)['"]?\s*:/g
  let m; const inner = block.slice(1, -1)
  for (let i = 0; i < inner.length; i++) { /* depth tracking below */ }
  depth = 0
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i]
    if (c === '{' || c === '[' || c === '(') depth++
    else if (c === '}' || c === ']' || c === ')') depth--
    else if (depth === 0 && (i === 0 || /[\s,]/.test(inner[i - 1]))) {
      const mm = inner.slice(i).match(/^['"]?([A-Za-z_][\w-]*|\d[\w.]*)['"]?\s*:/)
      if (mm) keys.push(mm[1])
    }
  }
  return keys
}
function tailwindFacts(src) {
  src = stripComments(src)
  const out = { colourKeys: [], fontFamilies: [], radiusKeys: [], radiusValues: [], spacingKeys: [], shadowKeys: [], darkMode: false, hexes: [] }
  if (/darkMode\s*:/.test(src)) out.darkMode = true
  const grab = name => {
    const m = src.match(new RegExp(`\\b${name}\\s*:\\s*\\{`)); if (!m) return null
    return braceBlock(src, src.indexOf('{', m.index + m[0].length - 1))
  }
  const colors = grab('colors'); if (colors) out.colourKeys = topLevelKeys(colors).slice(0, 40)
  const ff = grab('fontFamily')
  if (ff) {
    const re = /([A-Za-z][\w-]*)\s*:\s*(\[[^\]]*\]|['"][^'"]+['"])/g; let m
    while ((m = re.exec(ff))) {
      const key = m[1]; const strs = [...m[2].matchAll(/['"]([^'"]+)['"]/g)].map(x => x[1])
      const fam = firstFamily(strs.join(','), {}); if (fam) out.fontFamilies.push({ role: key, family: fam })
    }
  }
  const br = grab('borderRadius')
  if (br) { out.radiusKeys = topLevelKeys(br).slice(0, 20); out.radiusValues = [...br.matchAll(/:\s*['"]([\d.]+(?:rem|px))['"]/g)].map(x => x[1]).slice(0, 12) }
  const sp = grab('spacing'); if (sp) out.spacingKeys = topLevelKeys(sp).slice(0, 30)
  const sh = grab('boxShadow'); if (sh) out.shadowKeys = topLevelKeys(sh).slice(0, 12)
  out.hexes = [...(colors || '').matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g)].map(m => normHex('#' + m[1])).slice(0, 80)
  return out
}

function cssFacts(src) {
  src = stripComments(src)
  const out = { vars: {}, fonts: [], hexes: [], googleFamilies: [], radius: [], darkBlock: false }
  if (/(\.dark\b|\[data-theme=["']?dark|prefers-color-scheme:\s*dark|\.dark-mode)/.test(src)) out.darkBlock = true
  for (const m of src.matchAll(/--([a-zA-Z][\w-]{0,40})\s*:\s*([^;{}]{1,120});/g)) {
    if (!(m[1] in out.vars)) out.vars[m[1]] = m[2].trim()  // first definition wins (usually :root / light)
  }
  for (const m of src.matchAll(/font-family\s*:\s*([^;}]{1,200})/g)) { const f = firstFamily(m[1]); if (f) out.fonts.push(f) }
  for (const [k, v] of Object.entries(out.vars)) {
    if (/^(font|fonts)(-|$)/.test(k) || /font-(sans|serif|mono|display|heading|body)/.test(k)) { const f = firstFamily(v); if (f) out.fonts.push(f) }
    if (/^radius/.test(k) || /-radius/.test(k)) { const mm = v.match(/^([\d.]+)(rem|px)\b/); if (mm) out.radius.push(mm[1] + mm[2]) }
  }
  for (const m of src.matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g)) out.hexes.push(normHex('#' + m[1]))
  for (const m of src.matchAll(/fonts\.googleapis\.com\/css2?\?([^"')\s]+)/g)) {
    for (const f of m[1].matchAll(/family=([^&:;]+)/g)) out.googleFamilies.push(decodeURIComponent(f[1]).replace(/\+/g, ' '))
  }
  return out
}

function themeFileFacts(src) {
  src = stripComments(src)
  const hexes = [...src.matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g)].map(m => normHex('#' + m[1])).slice(0, 80)
  const fonts = []
  for (const m of src.matchAll(/fontFamily\s*:\s*['"]([^'"]{1,60})['"]/g)) { const f = firstFamily(m[1]); if (f) fonts.push(f) }
  const radius = [...src.matchAll(/(?:radius|borderRadius)\w*\s*:\s*(\d+(?:\.\d+)?)/g)].map(m => m[1] + 'px').slice(0, 8)
  return { hexes, fonts, radius }
}

function layoutFonts(src) { // returns ONLY font names (the file is never stored)
  const fonts = []
  for (const m of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]next\/font\/google['"]/g)) {
    for (const n of m[1].split(',')) { const nm = n.trim().split(/\s+as\s+/)[0]; if (nm) fonts.push(nm.replace(/_/g, ' ')) }
  }
  for (const m of src.matchAll(/fonts\.googleapis\.com\/css2?\?([^"'`\s]+)/g)) {
    for (const f of m[1].matchAll(/family=([^&:;]+)/g)) fonts.push(decodeURIComponent(f[1]).replace(/\+/g, ' '))
  }
  return [...new Set(fonts)]
}

const UI_LIBS = [
  ['tailwindcss', /^tailwindcss$/], ['nativewind', /^nativewind$/], ['radix-ui', /^@radix-ui\//], ['shadcn-style (cva+clsx+tailwind-merge)', /^class-variance-authority$/],
  ['framer-motion', /^(framer-motion|motion)$/], ['lucide', /^lucide-(react|react-native)$/], ['react-icons', /^react-icons$/], ['heroicons', /^@heroicons\//],
  ['mui', /^@mui\//], ['chakra-ui', /^@chakra-ui\//], ['mantine', /^@mantine\//], ['ant-design', /^antd$/], ['daisyui', /^daisyui$/],
  ['headlessui', /^@headlessui\//], ['styled-components', /^styled-components$/], ['emotion', /^@emotion\//], ['stitches/vanilla-extract/panda', /^(@stitches\/react|@vanilla-extract\/css|@pandacss\/dev)$/],
  ['gsap', /^gsap$/], ['three/r3f', /^(three|@react-three\/fiber)$/], ['recharts', /^recharts$/], ['storybook', /^@storybook\//],
  ['expo', /^expo$/], ['react-native-reanimated', /^react-native-reanimated$/], ['tamagui', /^(tamagui|@tamagui\/)/], ['react-native-paper', /^react-native-paper$/],
  ['react-native-elements/ui-kitten', /^(@rneui\/|react-native-elements|@ui-kitten\/)/], ['geist-font', /^geist$/], ['next-themes', /^next-themes$/],
]
function pkgFacts(src) {
  let j; try { j = JSON.parse(src) } catch { return null }
  const deps = { ...j.dependencies, ...j.devDependencies }
  const names = Object.keys(deps)
  const libs = UI_LIBS.filter(([, re]) => names.some(n => re.test(n))).map(([l]) => l)
  const fonts = names.filter(n => /^@fontsource(-variable)?\//.test(n)).map(n => titleCase(n.split('/')[1]))
  if (deps.geist) fonts.push('Geist')
  const frameworks = []
  if (deps.next) frameworks.push('next'); if (deps['react-native']) frameworks.push('react-native'); if (deps.expo) frameworks.push('expo')
  if (deps.vue || deps.nuxt) frameworks.push(deps.nuxt ? 'nuxt' : 'vue'); if (deps.svelte || deps['@sveltejs/kit']) frameworks.push('svelte')
  if (deps.astro) frameworks.push('astro'); if (deps.vite) frameworks.push('vite'); if (deps.react && !frameworks.length) frameworks.push('react')
  const tw = deps.tailwindcss ? String(deps.tailwindcss).replace(/^[^\d]*/, '').split('.')[0] : null
  return { libs, fonts, frameworks, twMajor: tw }
}

// Component / layout vocab (matched on kebab-case file or folder names)
const COMPONENT_CATS = {
  button: /(^|-)(button|btn)(-|$)/, card: /(^|-)card(s)?(-|$)/, input: /(^|-)(input|text-?field|textarea)(-|$)/, form: /(^|-)form(-|$)/,
  'select/dropdown': /(^|-)(select|dropdown|combobox|autocomplete|popover)(-|$)/, 'checkbox/switch/radio': /(^|-)(checkbox|switch|toggle|radio)(-|$)/,
  'modal/dialog': /(^|-)(modal|dialog|alert-dialog|lightbox)(-|$)/, 'drawer/sheet': /(^|-)(drawer|sheet|bottom-sheet|offcanvas)(-|$)/,
  tabs: /(^|-)tabs?(-|$)/, accordion: /(^|-)(accordion|collapsible|faq)(-|$)/, table: /(^|-)(table|data-table|datagrid|data-grid)(-|$)/,
  'toast/notification': /(^|-)(toast|toaster|notification|snackbar|alert)(-|$)/, badge: /(^|-)(badge|chip|tag|pill)(-|$)/, avatar: /(^|-)avatar(-|$)/,
  tooltip: /(^|-)tooltip(-|$)/, 'skeleton/loader': /(^|-)(skeleton|spinner|loader|loading)(-|$)/, 'pagination/stepper': /(^|-)(pagination|stepper|steps?|wizard)(-|$)/,
  breadcrumb: /(^|-)breadcrumbs?(-|$)/, calendar: /(^|-)(calendar|date-?picker)(-|$)/, chart: /(^|-)(chart|graph|sparkline)(-|$)/,
  carousel: /(^|-)(carousel|slider|swiper)(-|$)/, 'progress/meter': /(^|-)(progress|meter|gauge)(-|$)/, 'theme-toggle': /(^|-)(theme-toggle|mode-toggle|theme-switch|dark-mode)(-|$)/,
  'search/command': /(^|-)(search|command|cmdk|command-palette)(-|$)/, 'file-upload': /(^|-)(upload|dropzone|file-input)(-|$)/, 'rating/review': /(^|-)(rating|review|stars)(-|$)/,
  'empty-state': /(^|-)(empty|empty-state|not-found|error-boundary)(-|$)/, 'map/location': /(^|-)(map|location)(-|$)/, 'chat/message': /(^|-)(chat|message|conversation)(-|$)/,
}
const NAV_CATS = {
  'top navbar / header': /(^|-)(navbar|nav-bar|navigation|header|topbar|top-bar|top-nav|app-bar|appbar|menu-bar)(-|$)/,
  sidebar: /(^|-)(sidebar|side-bar|side-nav|sidenav|nav-rail)(-|$)/,
  'bottom tab bar': /(^|-)(bottom-nav|bottom-tabs?|tab-bar|tabbar|bottom-bar|bottom-navigation)(-|$)/,
  'mobile menu / hamburger': /(^|-)(mobile-nav|mobile-menu|hamburger|menu-toggle|nav-drawer)(-|$)/,
  'mega menu': /(^|-)(mega-menu|megamenu)(-|$)/, 'command palette': /(^|-)(command-palette|cmdk|command-menu)(-|$)/,
  breadcrumbs: /(^|-)breadcrumbs?(-|$)/, footer: /(^|-)footer(-|$)/,
}
const SECTION_CATS = {
  hero: /(^|-)hero(-|$)/, features: /(^|-)(features?|benefits?)(-|$)/, pricing: /(^|-)(pricing|plans?)(-|$)/, testimonials: /(^|-)(testimonials?|reviews?|social-proof)(-|$)/,
  faq: /(^|-)faq(s)?(-|$)/, cta: /(^|-)(cta|call-to-action)(-|$)/, stats: /(^|-)(stats?|metrics)(-|$)/, 'logo cloud / clients': /(^|-)(logo-cloud|logos|clients|partners|trusted-by|trusted)(-|$)/,
  team: /(^|-)(team|members?)(-|$)/, 'blog / posts': /(^|-)(blog|articles?)(-|$)/, contact: /(^|-)contact(-|$)/, newsletter: /(^|-)(newsletter|subscribe)(-|$)/,
  'bento grid': /(^|-)bento(-|$)/, gallery: /(^|-)(gallery|portfolio|showcase|case-stud(y|ies))(-|$)/, 'timeline / process': /(^|-)(timeline|process|how-it-works|roadmap)(-|$)/,
  integrations: /(^|-)integrations?(-|$)/, about: /(^|-)about(-|$)/, 'products / catalog grid': /(^|-)(products?|catalog|shop|storefront)(-|$)/, 'booking / appointment': /(^|-)(booking|appointment|reservation|schedule)(-|$)/,
}
const HERO_VARIANTS = {
  split: /hero.*(split|two-col|side)|(split|two-col).*hero/, centered: /hero.*(cent(er|re)|simple|minimal)|(cent(er|re)).*hero/,
  video: /hero.*video|video.*hero/, 'image / background': /hero.*(image|img|bg|background|photo)|(image|photo).*hero/,
  'gradient / aurora / mesh': /hero.*(gradient|aurora|mesh|glow)|(gradient|aurora).*hero/, '3d / animated': /hero.*(3d|three|spline|parallax|animated|particles)|(3d|parallax).*hero/,
  'with form / search': /hero.*(form|search|signup|email)/, 'with product mockup': /hero.*(mockup|screenshot|device|dashboard|app)/,
}
const APP_LAYOUTS = {
  'dashboard shell': /(^|-)(dashboard-(layout|shell)|app-shell|admin-layout|dashboard-layout)(-|$)/, 'auth / login / sign-up': /(^|-)(auth-layout|login|sign-?in|sign-?up|register)(-|$)/,
  'kanban / board': /(^|-)(kanban|board)(-|$)/, 'settings page': /(^|-)settings(-|$)/, 'profile page': /(^|-)profile(-|$)/, 'onboarding': /(^|-)onboarding(-|$)/,
  'checkout / cart': /(^|-)(checkout|cart|basket)(-|$)/, 'feed / list': /(^|-)(feed|timeline-feed|list-view)(-|$)/, 'detail screen / page': /(^|-)(detail|details|product-detail)(-|$)/,
}
function categorise(names, dict) {
  const res = {}
  for (const n of names) for (const [cat, re] of Object.entries(dict)) if (re.test(n)) res[cat] = (res[cat] || 0) + 1
  return res
}

const BUSINESS = {
  healthcare: /\b(clinic|dental|dentist|hospital|health|healthcare|medical|doctor|patient|pharmacy|wellness)\b/i,
  legal: /\b(law firm|lawyer|attorney|legal)\b/i,
  'restaurant / food': /\b(restaurant|cafe|café|food|menu|recipe|bakery|coffee)\b/i,
  'e-commerce': /\b(e-?commerce|shop|store|storefront|cart|checkout|marketplace)\b/i,
  'fintech / finance': /\b(fintech|bank|banking|payment|payments|finance|financial|trading|crypto|wallet|invoice)\b/i,
  'saas / dashboard': /\b(saas|dashboard|admin|analytics|crm|erp|back-?office)\b/i,
  portfolio: /\b(portfolio|resume|cv|personal (site|website)|developer portfolio)\b/i,
  education: /\b(education|course|courses|lms|school|learning|university)\b/i,
  'real estate / travel': /\b(real-?estate|property|properties|travel|hotel|booking|airbnb|tourism)\b/i,
  'agency / startup landing': /\b(landing|startup|agency|marketing site|marketing website|business website)\b/i,
  'design system / ui library': /\b(design[- ]system|ui[- ]kit|ui library|component library|components?|ui[- ]components?|design tokens)\b/i,
  'ai / chat': /\b(chatbot|chat ui|llm|ai app|openai|assistant)\b/i,
  blog: /\b(blog|cms|newsletter|docs|documentation)\b/i,
}
function businessTypes(c, readmeTop) {
  const hay = `${c.full_name} ${c.description} ${c.topics.join(' ')}`
  const out = Object.entries(BUSINESS).filter(([, re]) => re.test(hay)).map(([k]) => k)
  return out
}

// ───────────────────────── Phase 2: per-repo analysis ─────────────────────────
const rawUrl = (repo, branch, p) => `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(branch)}/${p.split('/').map(encodeURIComponent).join('/')}`

async function analyseRepo(c) {
  const tr = await cached('tree', `https://api.github.com/repos/${c.full_name}/git/trees/${encodeURIComponent(c.default_branch)}?recursive=1`,
    { api: true, json: true, derive: deriveTree })
  if (tr.status === 0 && tr.offline) return { skip: 'not in cache (offline run)' }
  if (tr.status !== 200 || !tr.data) return { skip: `file tree unavailable (HTTP ${tr.status})` }
  const tree = tr.data
  const sel = pickFiles(tree)
  const get = async (kind, p, opts = {}) => {
    const r = await cached(kind, rawUrl(c.full_name, c.default_branch, p), opts)
    return r.status === 200 ? r.data : null
  }
  const rec = { files: {} }
  const pkgs = []
  for (const [p] of sel.pkg) { const t = await get('raw', p); const f = t && pkgFacts(t); if (f) pkgs.push(f) }
  const pkg = pkgs.length ? {
    libs: [...new Set(pkgs.flatMap(x => x.libs))], fonts: [...new Set(pkgs.flatMap(x => x.fonts))],
    frameworks: [...new Set(pkgs.flatMap(x => x.frameworks))], twMajor: pkgs.map(x => x.twMajor).find(Boolean) || null,
  } : null
  let tw = null
  for (const [p] of sel.tailwind) { const t = await get('raw', p); if (t) { tw = tailwindFacts(t); break } }
  let shadcn = null
  for (const [p] of sel.components) { const t = await get('raw', p, { maxChars: 4000 }); if (t) { try { const j = JSON.parse(t); shadcn = { style: j.style || null, baseColor: j.tailwind?.baseColor || null, cssVariables: j.tailwind?.cssVariables ?? null, rsc: j.rsc ?? null } } catch {} } }
  const css = []
  for (const [p] of sel.css) { const t = await get('raw', p); if (t) css.push(cssFacts(t)) }
  const theme = []
  for (const [p] of sel.theme) { const t = await get('raw', p, { maxChars: 40000 }); if (t) theme.push(themeFileFacts(t)) }
  const layoutFontList = []
  for (const [p] of sel.layout) {
    const t = await get('layout', p, { derive: layoutFonts })
    if (Array.isArray(t)) layoutFontList.push(...t)
  }
  let readmeTop = ''
  for (const [p] of sel.readme) { readmeTop = (await get('readme', p, { maxChars: 3000 })) || '' }

  // ── merge CSS variables (first file that defines a var wins) ──
  const vars = {}
  for (const f of css) for (const [k, v] of Object.entries(f.vars)) if (!(k in vars)) vars[k] = v
  const COLOUR_NAMES = ['background', 'foreground', 'primary', 'secondary', 'accent', 'muted', 'border', 'ring', 'destructive', 'card', 'popover']
  const palette = {}
  const parsed = {}
  for (const n of COLOUR_NAMES) {
    const key = Object.keys(vars).find(k => k === n || k === `color-${n}` || k === `${n}-color`)
    if (!key) continue
    const col = parseColour(vars[key]); if (!col) continue
    parsed[n] = col; palette[n] = col.hex || col.oklch
  }
  const varNames = Object.keys(vars)
  const colourVarNames = varNames.filter(k => parseColour(vars[k])).slice(0, 40)
  const tokens = {
    cssVars: varNames.slice(0, 60),
    colourVars: colourVarNames,
    colourCount: colourVarNames.length,
    tailwindColours: tw ? tw.colourKeys : [],
    radius: [...new Set([...css.flatMap(f => f.radius), ...(tw ? tw.radiusValues : []), ...theme.flatMap(t => t.radius)])].slice(0, 10),
    radiusKeys: tw ? tw.radiusKeys : [],
    spacingKeys: tw ? tw.spacingKeys : [],
    shadowKeys: tw ? tw.shadowKeys : [],
    darkMode: !!(tw?.darkMode || css.some(f => f.darkBlock)),
    primaryHue: parsed.primary ? hueFamily(parsed.primary) : null,
    defaultTheme: parsed.background ? (lightnessOf(parsed.background) < 40 ? 'dark' : 'light') : null,
    hasShadcnVars: ['background', 'foreground', 'primary', 'muted', 'accent'].every(n => n in vars),
  }
  // ── fonts: union of every source, ordered by reliability ──
  const fontSet = []
  const addFont = f => { if (f && !fontSet.includes(f)) fontSet.push(f) }
  layoutFontList.forEach(addFont)
  if (tw) tw.fontFamilies.forEach(x => addFont(x.family))
  css.forEach(f => { f.googleFamilies.forEach(addFont); f.fonts.forEach(addFont) })
  theme.forEach(t => t.fonts.forEach(addFont))
  if (pkg) pkg.fonts.forEach(addFont)
  const fonts = fontSet.map(f => f.replace(/\s+/g, ' ')).slice(0, 8)
  // ── hex frequency (design files only) ──
  const hexCount = {}
  for (const h of [...(tw ? tw.hexes : []), ...css.flatMap(f => f.hexes), ...theme.flatMap(t => t.hexes)]) hexCount[h] = (hexCount[h] || 0) + 1
  const topHexes = Object.entries(hexCount).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([h]) => h)
  // ── components / layout from file names ──
  const names = tree.compNames
  const components = categorise(names, COMPONENT_CATS)
  const sections = categorise(names, SECTION_CATS)
  const navigation = categorise(names, NAV_CATS)
  const appLayouts = categorise(names, APP_LAYOUTS)
  const heroNames = names.filter(n => /(^|-)hero(-|$)/.test(n))
  const heroVariants = Object.keys(categorise(heroNames, HERO_VARIANTS))
  if (tree.flags.tabs) navigation['bottom tab bar'] = Math.max(1, navigation['bottom tab bar'] || 0)
  if (tree.flags.drawer) navigation['mobile menu / hamburger'] = Math.max(1, navigation['mobile menu / hamburger'] || 0)

  const designFiles = (tw ? 1 : 0) + css.length + theme.length + (shadcn ? 1 : 0)
  const stack = pkg ? { frameworks: pkg.frameworks, uiLibs: pkg.libs, tailwind: pkg.twMajor ? `v${pkg.twMajor}` : (tw ? 'config-only' : null) } : { frameworks: [], uiLibs: [], tailwind: tw ? 'config-only' : null }
  if (tree.flags.storybook) stack.uiLibs = [...new Set([...stack.uiLibs, 'storybook'])]
  return {
    ok: {
      repo: c.full_name, stars: c.stars, licence: c.license, language: c.language, topics: c.topics.slice(0, 12),
      business: businessTypes(c, readmeTop), sources: c.sources.slice(0, 8), stack, shadcn,
      tokens, palette, topHexes, fonts,
      components, sections, navigation, appLayouts, heroVariants,
      evidence: { designFilesParsed: designFiles, packageJson: !!pkg, treeFiles: tree.blobs, treeTruncated: tree.truncated, componentFilesNamed: names.length },
    },
    hasAnyData: designFiles > 0 || !!pkg || names.length > 0,
  }
}

async function pool(items, n, fn) {
  let i = 0
  const run = async () => { while (i < items.length) { const idx = i++; await fn(items[idx], idx) } }
  await Promise.all(Array.from({ length: n }, run))
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(CACHE, { recursive: true })
  const t0 = Date.now()
  let prev = null
  try { prev = JSON.parse(fs.readFileSync(path.join(OUT, 'summary.json'), 'utf8')) } catch {}
  const runs = prev ? (prev.runs || (prev.firstRun ? [prev.firstRun] : [])) : []
  if (prev && prev.runStats && prev.runStats.network > 0 && !runs.some(r => r.generatedAt === prev.generatedAt)) runs.push({ ...prev.runStats, elapsedSec: prev.elapsedSec, generatedAt: prev.generatedAt })
  const all = await collectCandidates()
  const candidates = all.slice(0, LIMIT)
  const analysed = [], skipped = []
  const todo = []
  const licensed = []
  for (const c of candidates) {
    const why = licenceVerdict(c.license)
    if (why) skipped.push({ repo: c.full_name, stars: c.stars, licence: c.license, reason: why })
    else licensed.push(c)
  }
  // Stratified selection: round-robin over search sources (highest stars first inside each) up to MAX_ANALYSE.
  const lists = new Map()
  for (const c of licensed) for (const src of c.sources) { if (!lists.has(src)) lists.set(src, []); lists.get(src).push(c) }
  for (const l of lists.values()) l.sort((a, b) => b.stars - a.stars)
  const picked = new Set(), ptr = new Map([...lists.keys()].map(k => [k, 0]))
  let progress = true
  while (picked.size < Math.min(MAX_ANALYSE, licensed.length) && progress) {
    progress = false
    for (const [src, l] of lists) {
      let i = ptr.get(src)
      while (i < l.length && picked.has(l[i].full_name)) i++
      if (i < l.length) { picked.add(l[i].full_name); i++; progress = true }
      ptr.set(src, i)
      if (picked.size >= MAX_ANALYSE) break
    }
  }
  for (const c of licensed) {
    if (picked.has(c.full_name)) todo.push(c)
    else skipped.push({ repo: c.full_name, stars: c.stars, licence: c.license, reason: 'not selected: analysis cap reached (round-robin across searches)' })
  }
  console.log(`[analyse] ${todo.length} licensed candidates to analyse; ${skipped.length} skipped on licence`)
  let done = 0
  const results = new Array(todo.length)
  await pool(todo, 6, async (c, idx) => {
    try {
      const r = await analyseRepo(c)
      results[idx] = { c, r }
    } catch (e) { results[idx] = { c, r: { skip: `error: ${String(e.message || e).slice(0, 100)}` } } }
    if (++done % 100 === 0) console.log(`[analyse] ${done}/${todo.length} (network ${stats.network}, cache hits ${stats.cacheHits})`)
  })
  let fetchedTrees = 0
  for (const { c, r } of results) {
    if (r.ok && r.hasAnyData) { analysed.push(r.ok); fetchedTrees++ }
    else if (r.ok) { fetchedTrees++; skipped.push({ repo: c.full_name, stars: c.stars, licence: c.license, reason: 'no analysable files found (no config, package.json or named components)' }) }
    else skipped.push({ repo: c.full_name, stars: c.stars, licence: c.license, reason: r.skip })
  }
  analysed.sort((a, b) => b.stars - a.stars)
  fs.writeFileSync(path.join(OUT, 'corpus.jsonl'), analysed.map(x => JSON.stringify(x)).join('\n') + '\n')
  fs.writeFileSync(path.join(OUT, 'skipped.jsonl'), skipped.map(x => JSON.stringify(x)).join('\n') + '\n')
  const skipReasons = {}
  for (const s of skipped) { const k = s.reason.replace(/\(.*\)$/, '(…)').replace(/\(HTTP \d+\)/, '(HTTP error)'); skipReasons[k] = (skipReasons[k] || 0) + 1 }
  const summary = {
    generatedAt: new Date().toISOString(), target: 1000,
    candidatesFound: all.length, candidatesConsidered: candidates.length,
    skippedTotal: skipped.length, skipReasons, treesFetched: fetchedTrees, analysed: analysed.length,
    analysedWithDesignFiles: analysed.filter(a => a.evidence.designFilesParsed > 0).length,
    runs, runStats: stats, searchQueriesCached: countFiles(path.join(CACHE, 'search')), elapsedSec: Math.round((Date.now() - t0) / 1000),
  }
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
  console.log('[done]', JSON.stringify(summary))
}
function countFiles(dir) { let n = 0; if (!fs.existsSync(dir)) return 0; for (const e of fs.readdirSync(dir, { withFileTypes: true })) n += e.isDirectory() ? countFiles(path.join(dir, e.name)) : 1; return n }

main().catch(e => { console.error(e); process.exit(1) })
