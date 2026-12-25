import { describe, expect, it } from 'vitest'
import ts from 'typescript'
import { sanitizeFiles } from '../sanitize-files'
import { STARTER_TEMPLATES } from '../starter-templates'
import { PREVIEW_TAILWIND_CONFIG } from '../design-system'
import { WYBER_UI_KIT_SOURCE } from '../wyber-ui-kit'
import { isStack2, newStackEnabled, rewriteBrandIcons, seedStack, tailwind4Css, STACK_FILE, STACK_MARKER, STACK2_DEPS, STACK2_IMPORTS } from './index'
import { REPLACED_KIT_COMPONENTS, STACK2_KIT } from './kit'
import { TAILWIND4_THEME_CSS } from './theme'

const marked = { [STACK_FILE]: { content: STACK_MARKER } }
const app = {
  'src/App.tsx': { content: "import { Github, Home as H } from 'lucide-react'\nimport { Dialog } from './wyber-ui'\nexport default function App() { return <><Github /><H /></> }" },
  'src/index.css': { content: '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n' },
}
const text = (v: unknown) => (typeof v === 'string' ? v : (v as { content: string }).content)

describe('the switch and the marker', () => {
  it('is off unless the setting says exactly on', () => {
    expect(newStackEnabled(undefined)).toBe(false)
    expect(newStackEnabled('true')).toBe(false)
    expect(newStackEnabled('on')).toBe(true)
  })
  it('leaves the starter files untouched when off, and for phone or non-React projects', () => {
    const t = STARTER_TEMPLATES['react-vite']
    expect(seedStack(t, 'react-vite', 'app', false)).toBe(t)
    expect(seedStack(t, 'react-vite', 'mobile', true)).toBe(t)
    expect(seedStack(STARTER_TEMPLATES.vue, 'vue', 'app', true)).toBe(STARTER_TEMPLATES.vue)
    expect(isStack2(seedStack(t, 'react-vite', 'website', true))).toBe(true)
  })
  it('reads only its own marker', () => {
    expect(isStack2({})).toBe(false)
    expect(isStack2({ 'package.json': { content: '{"dependencies":{"react":"^19"}}' } })).toBe(false)
    expect(isStack2({ [STACK_FILE]: 'not json' })).toBe(false)
    expect(isStack2({ ['/' + STACK_FILE]: STACK_MARKER })).toBe(true)
  })
})

describe('publish and download files', () => {
  it('keeps a project without the marker on the old stack', () => {
    const out = sanitizeFiles(app)
    const pkg = JSON.parse(text(out['package.json']))
    expect(pkg.dependencies.react).toBe('^18.3.1')
    expect(pkg.devDependencies.tailwindcss).toBe('^3.4.4')
    expect(out['tailwind.config.js']).toBeDefined()
    expect(text(out['src/index.css'])).toContain('@tailwind utilities;')
    expect(text(out['src/App.tsx'])).toContain("import { Github, Home as H } from 'lucide-react'")
    expect(text(out['src/wyber-ui.tsx'])).toBe(WYBER_UI_KIT_SOURCE)
    expect(out['src/wyber-brand-icons.tsx']).toBeUndefined()
  })

  it('gives a marked project the new stack, even over old pins', () => {
    const out = sanitizeFiles({ ...app, ...marked, 'package.json': { content: '{"dependencies":{"react":"^18.3.0","qrcode.react":"^3.1.0"},"devDependencies":{"autoprefixer":"^10"}}' }, 'index.html': { content: STARTER_TEMPLATES['react-vite']['index.html'].content } })
    const pkg = JSON.parse(text(out['package.json']))
    expect(pkg.dependencies).toMatchObject(STACK2_DEPS)
    expect(pkg.devDependencies.tailwindcss).toBe('4.3.5')
    expect(pkg.devDependencies.autoprefixer).toBeUndefined()
    expect(out['tailwind.config.js']).toBeUndefined()
    expect(text(out['postcss.config.js'])).toContain('@tailwindcss/postcss')
    // Self-contained: the publish builder deletes @import lines, so nothing may depend on one.
    expect(text(out['src/index.css'])).toContain('@tailwind utilities;')
    expect(text(out['src/index.css'])).not.toMatch(/@import\s+['"]/)
    expect(text(out['src/index.css'])).not.toMatch(/@tailwind\s+(base|components)/)
    expect(text(out['index.html'])).not.toContain('cdn.tailwindcss.com')
    expect(text(out['src/App.tsx'])).toContain("from './wyber-brand-icons'")
    expect(out['src/wyber-brand-icons.tsx']).toBeDefined()
  })

  it('replaces a React 18-only 3D version', () => {
    const out = sanitizeFiles({ ...app, ...marked, 'package.json': { content: '{"dependencies":{"@react-three/fiber":"^8.17.10"}}' } })
    expect(JSON.parse(text(out['package.json'])).dependencies['@react-three/fiber']).toBe('^9.8.2')
  })
  it('adds the 3D packages when the app imports them', () => {
    const out = sanitizeFiles({ ...app, ...marked, 'src/Scene.tsx': { content: "import * as THREE from 'three'\nimport { Canvas } from '@react-three/fiber'\nexport default () => <Canvas />" } })
    expect(JSON.parse(text(out['package.json'])).dependencies).toMatchObject({ three: '0.188.0', '@react-three/fiber': '^9.8.2' })
  })
  it('gives the same result when run twice', () => {
    const once = sanitizeFiles({ ...app, ...marked })
    const twice = sanitizeFiles(once)
    expect(text(twice['src/index.css'])).toBe(text(once['src/index.css']))
    expect(text(twice['src/App.tsx'])).toBe(text(once['src/App.tsx']))
  })
})

describe('index.css under Tailwind 4', () => {
  it('layers element rules so utilities still win, and leaves classes, tokens and keyframes alone', () => {
    const css = tailwind4Css("@import url('https://fonts.example/a.css');\n@tailwind base;\n:root { --background: 0 0% 0%; }\n* { margin: 0; }\nbody, h1:hover { color: red; }\n.card { padding: 1px; }\n@keyframes x { from { opacity: 0; } }\n@media (max-width: 600px) { h1 { font-size: 2rem; } .a { color: red; } }")
    const own = css.slice(css.indexOf('/* /wyber-tailwind4 */'))
    expect(css.startsWith("@import url('https://fonts.example/a.css');")).toBe(true)
    expect(own).toContain('@layer base {\n* { margin: 0; }\n}')
    expect(own).toContain('@layer base {\nbody, h1:hover { color: red; }\n}')
    expect(own).toMatch(/\n\.card \{ padding: 1px; \}/)
    expect(own).toMatch(/\n:root \{/)
    expect(own).toContain('@layer base {\nh1 { font-size: 2rem; }\n}\n.a { color: red; }')
  })

  it('carries every token, animation and keyframe of the old config', () => {
    const extend = (new Function(`return ${PREVIEW_TAILWIND_CONFIG}`)() as { theme: { extend: Record<string, Record<string, unknown>> } }).theme.extend
    for (const name of Object.keys(extend.colors)) expect(TAILWIND4_THEME_CSS).toContain(`--color-${name}:`)
    for (const name of Object.keys(extend.animation)) expect(TAILWIND4_THEME_CSS).toContain(`--animate-${name}: ${extend.animation[name]};`)
    for (const name of Object.keys(extend.keyframes)) expect(TAILWIND4_THEME_CSS).toContain(`@keyframes ${name} {`)
    for (const name of Object.keys(extend.fontFamily)) expect(TAILWIND4_THEME_CSS).toContain(`--font-${name}:`)
    for (const name of Object.keys(extend.borderRadius)) expect(TAILWIND4_THEME_CSS).toContain(`--radius-${name}:`)
  })
})

describe('hidden beside another display class', () => {
  it('hides it beside inline-flex, and still shows it from a breakpoint up', () => {
    expect(TAILWIND4_THEME_CSS).toMatch(/\.hidden:is\([^)]*\.inline-flex[^)]*\) \{ display: none; \}/)
    expect(TAILWIND4_THEME_CSS).toContain(String.raw`.hidden.md\:inline-flex { display: inline-flex; }`)
  })
})

describe('removed brand icons', () => {
  it('moves them, keeps aliases and line numbers, and leaves the rest', () => {
    const out = rewriteBrandIcons('src/components/Footer.tsx', "import {\n  LinkedinIcon,\n  Mail,\n  Twitter as Bird,\n} from 'lucide-react'\nx")
    expect(out).toContain("import { Mail } from 'lucide-react'; import { Linkedin as LinkedinIcon, Twitter as Bird } from '../wyber-brand-icons';")
    expect(out.split('\n').length).toBe(6)
    expect(rewriteBrandIcons('src/App.tsx', "import { Mail } from 'lucide-react'")).toBe("import { Mail } from 'lucide-react'")
  })
})

describe('the new kit', () => {
  it('replaces every component it means to, and compiles', () => {
    expect(STACK2_KIT.missing).toEqual([])
    const r = ts.transpileModule(STACK2_KIT.source, { reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } })
    expect(r.diagnostics ?? []).toEqual([])
  })
  it('keeps every export of the old kit, so the build prompt stays true', () => {
    const names = (s: string) => [...s.matchAll(/^export (?:function|const) (\w+)/gm)].map(m => m[1]).sort()
    expect(names(STACK2_KIT.source)).toEqual(names(WYBER_UI_KIT_SOURCE))
    expect(REPLACED_KIT_COMPONENTS.length).toBeGreaterThanOrEqual(11)
  })
  it('only imports packages the preview can load', () => {
    for (const m of STACK2_KIT.source.matchAll(/^import .* from '([^'.][^']*)'/gm)) expect(STACK2_IMPORTS[m[1]], m[1]).toBeDefined()
  })
})
