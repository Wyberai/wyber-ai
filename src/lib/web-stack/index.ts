// The new front-end stack for web projects (React 19, Tailwind 4, motion, current icons and charts, accessible kit components).
//
// A project is on it only when it carries the marker file `wyber-stack.json`. Every project without the marker builds exactly as
// before, so nothing that exists today changes. The marker is written when a brand new web project is started, and only while
// NEXT_PUBLIC_WEB_STACK_2=on. It is off by default. Turning the switch off again leaves marked projects on the new stack (their code
// was written for it); it only stops new ones.
//
// The marker lives in the project's files, so duplicates, restore points, GitHub and downloads keep the right stack with no
// database change.

import { BRAND_ICON_NAMES, BRAND_ICONS_SOURCE } from './brand-icons'
import { TAILWIND4_FRAMEWORK_CSS } from './framework'
import { TAILWIND4_THEME_CSS } from './theme'

export const STACK_FILE = 'wyber-stack.json'
export const STACK_MARKER = '{\n  "web": 2\n}\n'

export const newStackEnabled = (raw: string | undefined = process.env.NEXT_PUBLIC_WEB_STACK_2): boolean => raw === 'on'

const text = (v: unknown): string => (typeof v === 'string' ? v : (v as { content?: string } | undefined)?.content ?? '')

export function isStack2(files: Record<string, unknown> | null | undefined): boolean {
  const raw = text(files?.[STACK_FILE] ?? files?.['/' + STACK_FILE])
  if (!raw) return false
  try { return (JSON.parse(raw) as { web?: unknown }).web === 2 } catch { return false }
}

/** A starter file set for a brand new web project: unchanged when the switch is off, marked for the new stack when it is on. */
export function seedStack<T extends Record<string, unknown>>(template: T, framework: string, projectType: string | null | undefined, on = newStackEnabled()): T {
  if (!on || (framework !== 'react-vite' && framework !== 'react') || projectType === 'mobile') return template
  return { ...template, [STACK_FILE]: { path: STACK_FILE, content: STACK_MARKER, language: 'json' } }
}

// ── Versions ────────────────────────────────────────────────────────────────
// Exact versions, so the editor preview and the published build run the same code. Checked against npm on 24 Dec 2026.
// react-router stays on 7: version 8 needs Node 22.22, which the publish builder is not known to have.

export const STACK2_DEPS: Record<string, string> = {
  react: '19.3.1', 'react-dom': '19.3.1', 'react-is': '19.3.1',
  'react-router-dom': '7.18.8',
  'lucide-react': '1.96.0', recharts: '3.11.3',
  motion: '15.0.3', 'framer-motion': '15.0.3',
  'radix-ui': '1.9.1', cmdk: '1.1.1',
}

/** Added to package.json only when the app imports them. */
export const STACK2_OPTIONAL_DEPS: Record<string, string> = {
  sonner: '2.0.8', vaul: '1.1.2', '@tanstack/react-table': '8.21.3',
  '@dnd-kit/core': '6.3.1', '@dnd-kit/sortable': '10.0.0', '@dnd-kit/utilities': '3.2.2',
  three: '0.188.0', '@react-three/fiber': '9.8.2',
}

/** Packages the platform pins for old projects whose old pin does not accept React 19 (npm install would stop). */
export const STACK2_PEER_FIXES: Record<string, string> = {
  'qrcode.react': '^4.2.0', 'react-select': '^5.10.0', 'react-datepicker': '^8.0.0', 'emoji-picker-react': '^4.12.0', 'react-hot-toast': '^2.5.0',
  // 3D: fiber 8 and drei 9 are React 18 only.
  '@react-three/fiber': '^9.8.2', '@react-three/drei': '^10.7.9',
}

export const STACK2_DEV_DEPS: Record<string, string> = {
  tailwindcss: '4.3.5', '@tailwindcss/postcss': '4.3.5',
  '@types/react': '^19.0.0', '@types/react-dom': '^19.0.0',
}

export const STACK2_POSTCSS = "export default {\n  plugins: { '@tailwindcss/postcss': {} },\n}\n"

const ESM = 'https://esm.sh'
const REACT_EXTERNAL = '?external=react,react-dom'
const lib = (name: string, version: string, sub = '') => `${ESM}/${name}@${version}${sub}${REACT_EXTERNAL}`
const V = { ...STACK2_DEPS, ...STACK2_OPTIONAL_DEPS }

// Every package leaves React to the page's own import list (?external), so only one copy of React is ever loaded.
export const STACK2_IMPORTS: Record<string, string> = {
  'react': `${ESM}/react@${V.react}`,
  'react/jsx-runtime': `${ESM}/react@${V.react}/jsx-runtime`,
  'react-dom': `${ESM}/react-dom@${V['react-dom']}?external=react`,
  'react-dom/client': `${ESM}/react-dom@${V['react-dom']}/client?external=react,react-dom`,
  'react-router-dom': lib('react-router-dom', V['react-router-dom']),
  'lucide-react': lib('lucide-react', V['lucide-react']),
  'recharts': `${lib('recharts', V.recharts)}&deps=react-is@${V['react-is']}`,
  'framer-motion': lib('framer-motion', V['framer-motion']),
  // motion/react is framer-motion under its new name: one address for both keeps a single copy.
  'motion/react': lib('framer-motion', V['framer-motion']),
  'motion': lib('motion', V.motion),
  'radix-ui': lib('radix-ui', V['radix-ui']),
  'cmdk': lib('cmdk', V.cmdk),
  'sonner': lib('sonner', V.sonner),
  'vaul': lib('vaul', V.vaul),
  '@tanstack/react-table': lib('@tanstack/react-table', V['@tanstack/react-table']),
  '@dnd-kit/core': lib('@dnd-kit/core', V['@dnd-kit/core']),
  '@dnd-kit/sortable': lib('@dnd-kit/sortable', V['@dnd-kit/sortable']),
  '@dnd-kit/utilities': lib('@dnd-kit/utilities', V['@dnd-kit/utilities']),
  'clsx': `${ESM}/clsx@2.1.1`,
  'date-fns': `${ESM}/date-fns@3.6.0`,
  'zustand': lib('zustand', '4.5.2'),
  'axios': `${ESM}/axios@1.7.2`,
  'gsap': `${ESM}/gsap@3.12.5`,
  'gsap/ScrollTrigger': `${ESM}/gsap@3.12.5/ScrollTrigger`,
  'lenis': `${ESM}/lenis@1.1.14`,
  'three': `${ESM}/three@${V.three}`,
  // ?external=three: the 3D renderer and the app must share one copy.
  '@react-three/fiber': `${ESM}/@react-three/fiber@${V['@react-three/fiber']}?external=react,react-dom,three`,
}

/** A package the list above does not name, loaded from the CDN: it must still use the page's React. */
export const stack2Fallback = (spec: string): string => `${ESM}/${spec}${REACT_EXTERNAL}`

// ── Source files ────────────────────────────────────────────────────────────

export const BRAND_ICONS_PATH = 'src/wyber-brand-icons.tsx'

const removedName = (name: string): string | null => {
  const base = name.replace(/^Lucide/, '').replace(/Icon$/, '')
  return (BRAND_ICON_NAMES as readonly string[]).includes(base) ? base : null
}

const LUCIDE_IMPORT = /import\s*\{([^}]*)\}\s*from\s*(['"])lucide-react\2;?/g

/** Points imports of the removed brand icons at our copies. Line count is kept, so error line numbers still match. */
export function rewriteBrandIcons(path: string, content: string): string {
  if (!content.includes('lucide-react')) return content
  const parts = path.replace(/^\//, '').split('/')
  const up = parts.length - 2
  const from = `${up > 0 ? '../'.repeat(up) : './'}${parts[0] === 'src' ? '' : 'src/'}wyber-brand-icons`
  return content.replace(LUCIDE_IMPORT, (whole, list: string) => {
    const kept: string[] = []
    const moved: string[] = []
    for (const raw of list.split(',')) {
      const spec = raw.trim()
      if (!spec) continue
      const [name, alias] = spec.split(/\s+as\s+/)
      const base = removedName(name.trim())
      if (base) moved.push(`${base} as ${(alias ?? name).trim()}`)
      else kept.push(spec)
    }
    if (!moved.length) return whole
    const lines = '\n'.repeat(whole.split('\n').length - 1)
    const keep = kept.length ? `import { ${kept.join(', ')} } from 'lucide-react'; ` : ''
    return `${keep}import { ${moved.join(', ')} } from '${from}';${lines}`
  })
}

export { BRAND_ICONS_SOURCE, BRAND_ICON_NAMES }

// ── CSS ─────────────────────────────────────────────────────────────────────

const START = '/* wyber-tailwind4 */'
const END = '/* /wyber-tailwind4 */'

/** Splits CSS into top-level statements (rules, at-rules, comments), ignoring braces inside strings and comments. */
function statements(css: string): string[] {
  const out: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < css.length; i++) {
    const c = css[i]
    if (c === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2)
      i = end < 0 ? css.length : end + 1
    } else if (c === '"' || c === "'") {
      for (i++; i < css.length && css[i] !== c && css[i] !== '\n'; i++) if (css[i] === '\\') i++
    } else if (c === '(') {
      // url(...) and friends may hold ; or { }
      let open = 1
      for (i++; i < css.length && open; i++) { if (css[i] === '(') open++; else if (css[i] === ')') open-- }
      i--
    } else if (c === '{') depth++
    else if (c === '}') {
      if (--depth <= 0) { depth = 0; out.push(css.slice(start, i + 1)); start = i + 1 }
    } else if (c === ';' && depth === 0) { out.push(css.slice(start, i + 1)); start = i + 1 }
  }
  out.push(css.slice(start))
  return out.map(s => s.trim()).filter(Boolean)
}

const withoutComments = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '').trim()

/** True for a selector made only of elements and pseudo-classes (`*`, `body`, `h1, h2`, `a:hover`): weaker than any utility class. */
function elementOnly(selector: string): boolean {
  if (!selector || selector.includes(':root')) return false
  return !/[.#[]/.test(selector)
}

/**
 * Tailwind 4 puts utilities in a CSS layer, and a rule outside every layer beats them however weak its selector is. An app's own
 * `* { margin: 0 }` or `a { color: inherit }` would switch utilities off, so element rules go into the base layer, which is where they
 * ranked under Tailwind 3.
 */
function layerElementRules(css: string): string {
  return statements(css).map(statement => {
    const bare = withoutComments(statement)
    const brace = bare.indexOf('{')
    if (brace < 0) return statement
    const head = bare.slice(0, brace).trim()
    if (head.startsWith('@media') || head.startsWith('@supports')) {
      const inner = bare.slice(brace + 1, bare.lastIndexOf('}'))
      return `${head} {\n${layerElementRules(inner)}\n}`
    }
    if (head.startsWith('@')) return statement
    return elementOnly(head) ? `@layer base {\n${bare}\n}` : statement
  }).join('\n')
}

/**
 * Rewrites a project's index.css for Tailwind 4: the three `@tailwind` lines become the import plus our theme. Returns the remote
 * @imports (web fonts) separately, because the in-browser Tailwind cannot load them.
 */
export function splitTailwind4Css(css: string, framework = '@import "tailwindcss";'): { imports: string; css: string } {
  const own = css
    .replace(new RegExp(`${START.replace(/[*/]/g, '\\$&')}[\\s\\S]*?${END.replace(/[*/]/g, '\\$&')}`, 'g'), '')
    .replace(/@tailwind\s+(base|components|utilities|variants)\s*;/g, '')
    .replace(/@import\s+(url\()?['"]tailwindcss[^;]*;/g, '')
    .replace(/@config\s+[^;]+;/g, '')
    .replace(/@charset\s+[^;]+;/g, '')
  const imports: string[] = []
  const rest: string[] = []
  for (const s of statements(own)) {
    const bare = withoutComments(s)
    if (bare.startsWith('@import')) imports.push(bare)
    else rest.push(s)
  }
  return {
    imports: imports.join('\n'),
    css: `${START}\n${framework}\n${TAILWIND4_THEME_CSS}\n${END}\n${layerElementRules(rest.join('\n'))}\n`,
  }
}

/** index.css as publish and downloads need it: self-contained, with Tailwind's own rules written in rather than imported. */
export function tailwind4Css(css: string): string {
  const out = splitTailwind4Css(css, TAILWIND4_FRAMEWORK_CSS)
  return out.imports ? `${out.imports}\n${out.css}` : out.css
}
