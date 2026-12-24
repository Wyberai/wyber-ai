// Reads the app specs, gives each one a design no other has, writes the catalogue
// and the browser previews.   node scripts/app-store/build.mjs
import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const require = createRequire(join(root, 'package.json'))
const esbuild = require('esbuild')
const lib = join(root, 'src/lib/app-store')
const out = join(root, 'public/app-previews')
const KINDS = ['saas', 'webapp', 'mobile', 'website']
const ENGINE = { saas: 'saas', webapp: 'webapp', mobile: 'mobile', website: 'site' }

/* ---------- specs ---------- */
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const camel = (s) => slugify(s).replace(/-(\w)/g, (m, c) => c.toUpperCase())

function field(part, app) {
  const [label, type] = part.split(':').map((x) => x.trim())
  if (!type) throw new Error(`${app}: bad field "${part}"`)
  const f = { key: camel(label), label }
  if (['id', 'title', 'stage'].includes(f.key)) f.key = f.key + 'Value'
  let m
  if (type === 'p') f.type = 'person'
  else if (type === 'd') f.type = 'date'
  else if ((m = /^([$n])(\d+)-(\d+)$/.exec(type))) Object.assign(f, { type: m[1] === '$' ? 'money' : 'num', min: +m[2], max: +m[3] })
  else if (type.startsWith('s=')) Object.assign(f, { type: 'select', options: type.slice(2).split(',').map((x) => x.trim()) })
  else throw new Error(`${app}: unknown type "${type}"`)
  return f
}

function parse(kind, text) {
  return text.split(/^@/m).slice(1).map((block) => {
    const [head, ...lines] = block.trim().split('\n').map((l) => l.trim())
    const [name, tagline, nouns, view, verb] = head.split('|')
    const [noun, plural] = nouns.split('/')
    const get = (k) => (lines.find((l) => l.startsWith(k + ':')) || '').slice(2).trim()
    const spec = {
      slug: slugify(name), kind, name, tagline, noun, plural, view: view || 'table', verb: verb || '',
      fields: get('f').split(';').filter(Boolean).map((p) => field(p, name)),
      stages: get('s').split(',').map((x) => x.trim()).filter(Boolean),
      items: get('i').split(';').map((x) => x.trim()).filter(Boolean),
      about: get('a'),
    }
    for (const [k, v] of [['tagline', tagline], ['noun', plural]]) if (!v) throw new Error(`${name}: missing ${k}`)
    if (spec.stages.length < 3 || spec.items.length < 6 || !spec.fields.length) throw new Error(`${name}: too thin`)
    if (kind === 'website' && !spec.about) throw new Error(`${name}: website needs an "a:" line`)
    return spec
  })
}

/* ---------- designs ---------- */
const FONTS = [
  ['Bricolage Grotesque', 'Instrument Sans'], ['Fraunces', 'Figtree'], ['Space Grotesk', 'Inter'], ['Syne', 'Manrope'],
  ['Playfair Display', 'Source Sans 3'], ['Sora', 'DM Sans'], ['Archivo', 'Work Sans'], ['Instrument Serif', 'Geist'],
  ['Unbounded', 'Onest'], ['Libre Caslon Text', 'Karla'], ['Lexend', 'Nunito Sans'], ['Chakra Petch', 'IBM Plex Sans'],
  ['Newsreader', 'Albert Sans'], ['Outfit', 'Public Sans'], ['Epilogue', 'Rubik'], ['Spectral', 'Hanken Grotesk'],
  ['Red Hat Display', 'Red Hat Text'], ['Young Serif', 'Mulish'], ['Big Shoulders Display', 'Barlow'], ['Urbanist', 'Atkinson Hyperlegible'],
  ['DM Serif Display', 'Plus Jakarta Sans'], ['Anybody', 'Asap'], ['Literata', 'Schibsted Grotesk'], ['Josefin Sans', 'Cabin'],
  ['Bitter', 'Raleway'], ['Kanit', 'Sarabun'], ['Gloock', 'Wix Madefor Text'],
]
const HERO = { saas: ['cards', 'lead', 'filled', 'ring'], webapp: ['grid', 'list', 'feature'], mobile: ['ring', 'filled', 'lead', 'bars'], website: ['split', 'flip', 'centre', 'giant', 'mosaic', 'stack'] }
const AXES = {
  layout: ['side', 'top', 'rail', 'center', 'right', 'dock'],
  surface: ['line', 'soft', 'glass', 'block', 'tonal', 'edge'],
  pattern: ['none', 'grid', 'dots', 'aurora', 'stripes', 'rings'],
  radius: [0, 4, 8, 14, 20, 28],
  motion: ['rise', 'slide', 'zoom', 'blur', 'flip', 'drop', 'wipe'],
  mode: ['light', 'dark', 'tint'],
  density: ['regular', 'airy', 'tight'],
  sheet: ['right', 'center', 'bottom'],
  list: ['rows', 'tiles', 'checks', 'banners', 'numbered', 'rail'],
  dash: ['classic', 'side', 'band', 'pipeline', 'spotlight'],
  art: ['shapes', 'waves', 'blocks', 'rings', 'bars', 'lines', 'arcs', 'letter'],
}

function rand(seed) {
  let s = 2166136261
  for (let i = 0; i < seed.length; i++) s = Math.imul(s ^ seed.charCodeAt(i), 16777619)
  return () => { s = Math.imul(s ^ (s >>> 15), 2246822507); s = Math.imul(s ^ (s >>> 13), 3266489909); return ((s ^= s >>> 16) >>> 0) / 4294967296 }
}
const DIFF = ['layout', 'hero', 'offer', 'font', 'mode', 'surface', 'pattern', 'radius', 'motion', 'art', 'list', 'dash']
export const distance = (a, b) => DIFF.filter((k) => a[k] !== b[k]).length
const hueGap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))

function designFor(spec, index, taken) {
  const r = rand(spec.slug)
  const pick = (a) => a[Math.floor(r() * a.length)]
  for (let attempt = 0; attempt < 4000; attempt++) {
    const d = Object.fromEntries(Object.entries(AXES).map(([k, v]) => [k, pick(v)]))
    const [display, body] = FONTS[Math.floor(r() * FONTS.length)]
    Object.assign(d, {
      font: display, display, body,
      hero: HERO[spec.kind][(index + attempt) % HERO[spec.kind].length],
      offer: spec.kind === 'website' ? pick(['grid', 'tilt', 'rows', 'marquee']) : '',
      hue: Math.round((index * 137.508 + KINDS.indexOf(spec.kind) * 41 + attempt * 7) % 360),
      chroma: +(0.09 + r() * 0.1).toFixed(3), shift: Math.round(30 + r() * 190),
      weight: pick([500, 600, 700]), track: pick([-0.035, -0.02, -0.01, 0]), caps: r() > 0.5,
      width: pick([1040, 1180, 1320]), spring: pick([140, 200, 280, 380]),
    })
    // Differ from every other app of this type on four axes or more, and never
    // share type, shape and colour family with any app at all.
    const clash = taken.some((t) => (t.kind === spec.kind && distance(t.d, d) < 4) || (t.d.font === d.font && hueGap(t.d.hue, d.hue) < 25 && t.d.mode === d.mode))
    if (!clash) return d
  }
  throw new Error('No free design left for ' + spec.name)
}

/* ---------- run ---------- */
const specs = []
for (const kind of KINDS) {
  const dir = join(root, 'scripts/app-store/specs')
  const files = readdirSync(dir).filter((f) => f.startsWith(kind + '-')).sort()
  files.forEach((f) => specs.push(...parse(kind, readFileSync(join(dir, f), 'utf8').replace(/\r/g, ''))))
}
const seen = new Set()
for (const s of specs) { if (seen.has(s.slug)) throw new Error('Two apps named ' + s.name); seen.add(s.slug) }

const taken = []
const counts = {}
for (const s of specs) {
  counts[s.kind] = (counts[s.kind] ?? -1) + 1
  s.design = designFor(s, counts[s.kind], taken)
  taken.push({ kind: s.kind, d: s.design })
}

const sources = {}
for (const f of ['theme.ts', 'core.tsx', 'saas.tsx', 'webapp.tsx', 'mobile.tsx', 'site.tsx', 'server.mjs']) sources[f] = readFileSync(join(lib, 'engine', f), 'utf8')
writeFileSync(join(lib, 'catalog.generated.json'), JSON.stringify(specs))
writeFileSync(join(lib, 'engine-sources.generated.json'), JSON.stringify(sources))

// Screenshots stay: only the test step can retake them.
mkdirSync(out, { recursive: true })
for (const f of readdirSync(out)) if (/\.(html|js)$/.test(f)) rmSync(join(out, f))
mkdirSync(out, { recursive: true })
for (const [kind, engine] of Object.entries(ENGINE)) {
  await esbuild.build({
    stdin: { contents: `import React from 'react';import{createRoot}from'react-dom/client';import App from './${engine}';createRoot(document.getElementById('root')).render(<App spec={window.__SPEC__}/>)`, resolveDir: join(lib, 'engine'), loader: 'tsx' },
    bundle: true, minify: true, format: 'iife', jsx: 'automatic', outfile: join(out, `engine-${kind}.js`), define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'warning',
    nodePaths: [join(root, 'node_modules')],
  })
}
const safe = (o) => JSON.stringify(o).replace(/</g, '\\u003c')
for (const s of specs) {
  writeFileSync(join(out, s.slug + '.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${s.name}</title></head><body><div id="root"></div><script>window.__SPEC__=${safe(s)}</script><script src="engine-${s.kind}.js"></script></body></html>`)
}
console.log(KINDS.map((k) => `${k} ${counts[k] === undefined ? 0 : counts[k] + 1}`).join(', '), `= ${specs.length} apps`)
