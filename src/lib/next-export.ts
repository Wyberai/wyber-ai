// A download of a web app arranged as a Next.js project with TypeScript. The app's own screens are kept as they are and
// run in the browser, as before; this changes the project around them. It does not turn them into server-rendered pages.

type Files = Record<string, { content: string }>

/** Why this project cannot be arranged for Next.js, or '' when it can. */
export function nextExportBlocker(files: Files): string {
  let pkg: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
  try { pkg = JSON.parse(files['package.json']?.content ?? '') } catch { return 'This project has no package.json to convert.' }
  if (pkg.dependencies?.next || pkg.devDependencies?.next) return 'This project already uses Next.js.'
  if (!files['src/App.tsx'] && !files['src/App.jsx']) return 'Only web apps with src/App can be downloaded as Next.js.'
  if (Object.keys(files).some(p => p.startsWith('api/'))) return 'This project has server code in api/ that needs converting by hand.'
  return ''
}

const SOURCE = /\.(tsx?|jsx?)$/

/** Vite's settings become Next.js public settings: both are visible in the browser. */
const convertEnv = (code: string): string => code
  .replace(/import\.meta\.env\.VITE_([A-Z0-9_]+)/g, 'process.env.NEXT_PUBLIC_$1')
  .replace(/import\.meta\.env\.DEV\b/g, "(process.env.NODE_ENV !== 'production')")
  .replace(/import\.meta\.env\.PROD\b/g, "(process.env.NODE_ENV === 'production')")
  .replace(/import\.meta\.env\.MODE\b/g, 'process.env.NODE_ENV')

const htmlText = (html: string, pattern: RegExp, fallback: string): string => (pattern.exec(html)?.[1] ?? fallback).trim()

export function toNextProject(files: Files, name: string): Files {
  const blocker = nextExportBlocker(files)
  if (blocker) throw new Error(blocker)
  const out: Files = {}
  for (const [path, file] of Object.entries(files)) {
    // The Vite entry and settings have no place in a Next.js project.
    if (/^(index\.html|vite\.config\.[cm]?[tj]s|src\/main\.[tj]sx|vercel\.json|netlify\.toml|tsconfig(\.\w+)?\.json|src\/vite-env\.d\.ts)$/.test(path)) continue
    out[path] = SOURCE.test(path) ? { content: convertEnv(file.content) } : file
  }

  const html = files['index.html']?.content ?? ''
  const title = htmlText(html, /<title>([^<]*)<\/title>/i, name || 'App')
  const description = htmlText(html, /<meta\s+name=["']description["']\s+content=["']([^"']*)["']/i, '')
  const links = [...html.matchAll(/<link\b[^>]*href=["'](https:\/\/fonts\.[^"']+)["'][^>]*>/gi)].filter(m => /stylesheet/i.test(m[0])).map(m => m[1])

  // Global styles are imported by the Vite entry, which is being removed, so the layout takes them over.
  const entry = files['src/main.tsx']?.content ?? files['src/main.jsx']?.content ?? ''
  const styles = [...entry.matchAll(/import\s+['"]([^'"]+\.css)['"]/g)].map(m => (m[1].startsWith('./') ? `../src/${m[1].slice(2)}` : m[1]))

  // Components that wrapped <App /> in the old entry. The usual ones are carried over; any other is named for the owner.
  const used = [...entry.matchAll(/<([A-Z][\w.]*)(?=[\s>\/])/g)].map(m => m[1]).filter(tag => !['App', 'React.StrictMode', 'StrictMode'].includes(tag))
  const known: Record<string, string> = {
    WyberErrorBoundary: "import WyberErrorBoundary from '../../src/WyberErrorBoundary'",
    BrowserRouter: "import { BrowserRouter } from 'react-router-dom'",
    HashRouter: "import { HashRouter } from 'react-router-dom'",
  }
  const carried = [...new Set(used.filter(tag => tag in known))]
  const unknown = [...new Set(used.filter(tag => !(tag in known)))]
  const tree = carried.reduceRight((inner, tag) => `<${tag}>${inner}</${tag}>`, '<App />')

  out['app/layout.tsx'] = { content: `${styles.map(s => `import ${JSON.stringify(s)}\n`).join('')}import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = { title: ${JSON.stringify(title)}, description: ${JSON.stringify(description)} }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>${links.map(l => `\n        <link rel="stylesheet" href={${JSON.stringify(l)}} />`).join('')}
      </head>
      <body><div id="root">{children}</div></body>
    </html>
  )
}
` }
  // Every address shows the app, so its own router keeps working. It loads in the browser only, like the original.
  out['app/[[...slug]]/page.tsx'] = { content: `import AppShell from './app-shell'

export default function Page() {
  return <AppShell />
}
` }
  out['app/[[...slug]]/app-shell.tsx'] = { content: `'use client'
import dynamic from 'next/dynamic'

const ClientApp = dynamic(() => import('./client-app'), { ssr: false })

export default function AppShell() {
  return <ClientApp />
}
` }
  out['app/[[...slug]]/client-app.tsx'] = { content: `'use client'
import App from '../../src/App'
${carried.map(tag => known[tag] + '\n').join('')}
export default function ClientApp() {
  return ${tree}
}
` }

  const pkg = JSON.parse(files['package.json'].content)
  const dependencies = { ...pkg.dependencies, next: '^16.0.0' }
  const devDependencies: Record<string, string> = { ...pkg.devDependencies, typescript: pkg.devDependencies?.typescript ?? '^5', '@types/react': pkg.devDependencies?.['@types/react'] ?? '^19', '@types/node': '^22' }
  const tailwindVite = !!devDependencies['@tailwindcss/vite'] || !!dependencies['@tailwindcss/vite']
  for (const bag of [dependencies, devDependencies]) for (const key of Object.keys(bag)) if (key === 'vite' || key.startsWith('vite-') || key.startsWith('@vitejs/') || key === '@tailwindcss/vite') delete bag[key]
  if (tailwindVite) {
    devDependencies['@tailwindcss/postcss'] = '^4'
    out['postcss.config.mjs'] = { content: "export default { plugins: { '@tailwindcss/postcss': {} } }\n" }
  }
  out['package.json'] = { content: JSON.stringify({ ...pkg, type: pkg.type, scripts: { dev: 'next dev', build: 'next build', start: 'next start' }, dependencies, devDependencies }, null, 2) + '\n' }
  out['tsconfig.json'] = { content: JSON.stringify({
    compilerOptions: { target: 'ES2022', lib: ['dom', 'dom.iterable', 'es2022'], allowJs: true, skipLibCheck: true, strict: false, noEmit: true, esModuleInterop: true, module: 'esnext', moduleResolution: 'bundler', resolveJsonModule: true, isolatedModules: true, jsx: 'react-jsx', incremental: true, plugins: [{ name: 'next' }], paths: { '@/*': ['./src/*'] } },
    include: ['next-env.d.ts', '**/*.ts', '**/*.tsx'], exclude: ['node_modules'],
  }, null, 2) + '\n' }
  // The original was built without a type check, so type errors must not stop the first Next.js build.
  out['next.config.mjs'] = { content: '/** @type {import(\'next\').NextConfig} */\nexport default { typescript: { ignoreBuildErrors: true } }\n' }
  out['NEXTJS.md'] = { content: `# Running this as a Next.js project

\`\`\`bash
npm install
npm run dev
\`\`\`

- Your screens are unchanged and run in the browser. They are not server-rendered.
- Settings that started with \`VITE_\` now start with \`NEXT_PUBLIC_\`. Anything with that prefix is visible to visitors.
- Type errors do not stop the build (see \`next.config.mjs\`). Run \`npx tsc --noEmit\` to see them.
${unknown.length ? `- **Check this:** the old entry file also used ${unknown.join(', ')}. Add what you need in \`app/[[...slug]]/client-app.tsx\`.\n` : ''}` }
  return out
}
