// Turns a catalogue entry into the files a person gets: an editor project for
// "Build on this", or a ready-to-run folder for "Use this". Server only.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import catalog from './catalog.generated.json'
import sources from './engine-sources.generated.json'
import fullApps from './full-apps.generated.json'

export type App = (typeof catalog)[number]
export const APPS = catalog as App[]
export const findApp = (slug: string) => APPS.find((a) => a.slug === slug)
export const ENGINE: Record<string, string> = { saas: 'saas', webapp: 'webapp', mobile: 'mobile', website: 'site' }
export const KIND_LABEL: Record<string, string> = { saas: 'SaaS', webapp: 'Web app', mobile: 'Mobile', website: 'Website' }

const src = sources as Record<string, string>

// Apps that have their own server, database and screens (built from apps-full/).
export type FullApp = { shots: { file: string; label: string }[]; port: number; features: string[]; missing: string }
export const fullApp = (slug: string): FullApp | undefined => (fullApps as unknown as Record<string, FullApp>)[slug]

// What a buyer needs to run the app: its folder and the shared kit, without tests.
export function fullFiles(slug: string): Record<string, string> {
  const out: Record<string, string> = {}
  const walk = (rel: string) => {
    for (const e of readdirSync(join(process.cwd(), 'apps-full', rel), { withFileTypes: true })) {
      const path = `${rel}/${e.name}`
      if (e.isDirectory()) { if (e.name !== 'data') walk(path) }
      else if (!/^(testing|test|ui-test|store)\.mjs$/.test(e.name)) out[path] = readFileSync(join(process.cwd(), /* turbopackIgnore: true */ 'apps-full', path), 'utf8')
    }
  }
  walk('_kit')
  walk(slug)
  return out
}

function fullDownload(app: App, full: FullApp): Record<string, string> {
  const url = `http://localhost:${full.port}`
  return {
    ...fullFiles(app.slug),
    'Start.cmd': `@echo off\r\ncd /d "%~dp0"\r\nstart "" ${url}\r\nif exist node.exe (node.exe ${app.slug}\\app.mjs) else (node ${app.slug}\\app.mjs)\r\npause\r\n`,
    'start.sh': `cd "$(dirname "$0")" && node ${app.slug}/app.mjs\n`,
    'README.md': `# ${app.name}\n\nWindows: double-click Start.cmd. Mac or Linux: run  sh start.sh\nNeeds Node 22.13 or newer unless a node.exe is in this folder. Then open ${url}\nThe first visit creates the owner account. What the app does, and what it does not, is in ${app.slug}/README.md.\n`,
  }
}

export function projectFiles(app: App): Record<string, { path: string; content: string; language: string }> {
  const engine = ENGINE[app.kind]
  const files: Record<string, string> = {
    'src/App.tsx': `import Screen from './engine/${engine}'\nimport spec from './spec'\n\n// Everything that makes this app its own is in spec.ts: its name, words, colours, layout and sample\n// records. The screen is drawn from those settings by the code in ./engine. Change spec.ts, or ask\n// for a change in the chat.\nexport default function App() {\n  return <Screen spec={spec} />\n}\n`,
    'src/spec.ts': `export default ${JSON.stringify(app, null, 2)}\n`,
    'src/engine/core.tsx': src['core.tsx'],
    'src/engine/theme.ts': src['theme.ts'],
    [`src/engine/${engine}.tsx`]: src[`${engine}.tsx`],
    'index.html': `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${app.name}</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.tsx"></script>\n  </body>\n</html>\n`,
    'src/main.tsx': `import React from 'react'\nimport { createRoot } from 'react-dom/client'\nimport App from './App'\n\ncreateRoot(document.getElementById('root')!).render(<App />)\n`,
    'vite.config.js': `import { defineConfig } from 'vite'\nimport react from '@vitejs/plugin-react'\n\nexport default defineConfig({ plugins: [react()] })\n`,
    'package.json': JSON.stringify({ name: app.slug, private: true, version: '1.0.0', type: 'module', scripts: { dev: 'vite', build: 'vite build' }, dependencies: { react: '^18.3.1', 'react-dom': '^18.3.1', 'framer-motion': '^11.0.0' }, devDependencies: { '@vitejs/plugin-react': '^4.3.1', vite: '^5.3.1' } }, null, 2),
  }
  return Object.fromEntries(Object.entries(files).map(([path, content]) => [path, { path, content, language: path.endsWith('.json') ? 'json' : path.endsWith('.html') ? 'html' : path.endsWith('.js') ? 'javascript' : 'typescript' }]))
}

function readme(app: App) {
  const site = app.kind === 'website'
  return `# ${app.name}
${app.tagline}

## Start it
Windows: double-click Start.cmd. Mac or Linux: run  sh start.sh  (needs Node 22.13 or newer).
Then open http://localhost:4321
${site ? 'The site is at /. Requests people send are at /admin, where you create your owner account the first time.' : 'The first visit asks you to create the owner account.'}

## Put it online
Run the same folder on any host that runs Node, with HOST=0.0.0.0 and HTTPS in front of it.
Create your owner account as soon as it is up: the first person to visit can claim it.
${app.kind === 'mobile' ? 'On a phone, open the address and choose "Add to Home Screen".\n' : ''}
## Connect other tools (signed in)
- Records: GET, POST /api/records and PATCH, DELETE /api/records/:id
- API key:  POST /api/keys        {"label":"my tool"}
- Webhooks: POST /api/webhooks    {"url":"https://..."}   signed with x-signature
- AI assistants (MCP): POST /mcp with the header  Authorization: Bearer YOUR_KEY

Payments, email and messaging are not connected. Your data is in data.sqlite beside this file.
The source is in the source folder.
`
}

/** The ready-to-run folder. `bundle` is the built engine for this app's type. */
export function downloadFiles(app: App, bundle: string): Record<string, string> {
  const full = fullApp(app.slug)
  if (full) return fullDownload(app, full)
  const json = JSON.stringify(app).replace(/</g, '\\u003c')
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${app.name}</title></head><body><div id="root"></div><script>window.__SPEC__=${json}</script><script>${bundle.replace(/<\/script/gi, '<\\/script')}</script></body></html>`
  const out: Record<string, string> = {
    'index.html': page,
    'server.mjs': src['server.mjs'],
    'spec.json': JSON.stringify(app, null, 2),
    'Start.cmd': '@echo off\r\ncd /d "%~dp0"\r\nstart "" http://localhost:4321\r\nif exist node.exe (node.exe server.mjs) else (node server.mjs)\r\npause\r\n',
    'start.sh': 'cd "$(dirname "$0")" && node server.mjs\n',
    'README.md': readme(app),
  }
  for (const [path, file] of Object.entries(projectFiles(app))) out['source/' + path] = file.content
  return out
}
