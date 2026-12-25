// What the two preview bundlers (in the browser: wyber-preview/engine.ts; on the server: api/web-bundle) do differently for a project on
// the new stack. Both call this, so they cannot drift apart. Publish and downloads go through sanitizeFiles instead.

import { TOKEN_VARS_CSS } from '@/lib/design-system'
import { STACK2_KIT } from './kit'
import { BRAND_ICONS_PATH, BRAND_ICONS_SOURCE, STACK2_IMPORTS, rewriteBrandIcons, splitTailwind4Css, stack2Fallback } from './index'

export const TAILWIND4_BROWSER = 'https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.5'

/** Kit on the new libraries, brand icon copies, and brand imports pointed at them. `files` keys start with '/'. */
export function prepareStack2Files(files: Record<string, string>): void {
  for (const [path, content] of Object.entries(files)) {
    if (/\.(tsx?|jsx?)$/.test(path)) files[path] = rewriteBrandIcons(path, content)
  }
  files['/src/wyber-ui.tsx'] ??= STACK2_KIT.source
  files['/' + BRAND_ICONS_PATH] ??= BRAND_ICONS_SOURCE
}

/** How to treat an import that is not a project file. Null means "look in the project". */
export function stack2External(spec: string): { path: string; external: true; sideEffects: false } | null {
  // sideEffects: false drops the import of a library whose components the app never uses, so it is never downloaded.
  if (STACK2_IMPORTS[spec]) return { path: spec, external: true, sideEffects: false }
  if (spec.startsWith('.') || spec.startsWith('/') || spec.startsWith('@/') || /^https?:/.test(spec)) return null
  if (spec.startsWith('src/')) return null
  return { path: stack2Fallback(spec), external: true, sideEffects: false }
}

/** The part of the preview page's <head> that loads React and Tailwind, plus the app's own styles. */
export function stack2Head(css: string): string {
  const app = splitTailwind4Css(css)
  return `<script type="importmap">${JSON.stringify({ imports: STACK2_IMPORTS })}</script>
  <style>
    ${TOKEN_VARS_CSS}
    @layer base {
      html, body, #root { height: 100%; width: 100%; }
      body { background: hsl(var(--background)); color: hsl(var(--foreground)); font-family: var(--font-sans, 'Inter', ui-sans-serif, system-ui, sans-serif); -webkit-font-smoothing: antialiased; }
    }
    @keyframes wSlideUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
  </style>
  <style>${app.imports}</style>
  <script src="${TAILWIND4_BROWSER}"></script>
  <style type="text/tailwindcss" id="app-styles">${app.css}</style>`
}
