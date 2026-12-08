// Settings files so a downloaded web project can go straight onto common hosts. Only added to plain Vite projects, and
// never over a file the project already has.

type Files = Record<string, { content?: string } | string>
const text = (v: Files[string] | undefined): string => (v === undefined ? '' : typeof v === 'string' ? v : (v.content ?? ''))

export function isViteApp(files: Files): boolean {
  try {
    const pkg = JSON.parse(text(files['package.json']) || '{}')
    const deps = { ...pkg.dependencies, ...pkg.devDependencies }
    return !!deps.vite && !deps.next
  } catch { return false }
}

/**
 * Generated screens use JSX without importing React. Without a setting that says so, the downloaded project builds and
 * then stops on opening with "React is not defined". WyberAi's own preview and publish set this themselves.
 */
export function viteConfigFiles(files: Files): Record<string, string> {
  if (!isViteApp(files) || Object.keys(files).some(p => /^vite\.config\.[cm]?[tj]s$/.test(p))) return {}
  // Vue and Svelte projects set up their own compiler.
  if (Object.keys(files).some(p => /\.(vue|svelte)$/.test(p))) return {}
  return { 'vite.config.js': "import { defineConfig } from 'vite'\n\nexport default defineConfig({\n  esbuild: { jsx: 'automatic' },\n})\n" }
}

export function hostingFiles(files: Files): Record<string, string> {
  if (!isViteApp(files)) return {}
  const has = (p: string) => p in files
  const hasServerFiles = Object.keys(files).some(p => /^api\//.test(p))
  const out: Record<string, string> = {}
  // A single-page app needs every address to load index.html; server addresses under /api are left alone.
  if (!has('vercel.json')) out['vercel.json'] = JSON.stringify({ buildCommand: 'npx vite build', outputDirectory: 'dist', rewrites: [{ source: '/((?!api/).*)', destination: '/index.html' }] }, null, 2) + '\n'
  // These two hosts do not run this project's api/ folder, so they are only offered when there is none.
  if (!hasServerFiles) {
    if (!has('netlify.toml')) out['netlify.toml'] = '[build]\n  command = "npx vite build"\n  publish = "dist"\n\n[[redirects]]\n  from = "/*"\n  to = "/index.html"\n  status = 200\n'
    if (!has('public/_redirects')) out['public/_redirects'] = '/*  /index.html  200\n'
  }
  return out
}

export function hostingGuide(files: Files): string {
  if (!isViteApp(files)) return ''
  const hasServerFiles = Object.keys(files).some(p => /^api\//.test(p))
  return `
## Putting it online
Add the settings listed in \`.env.example\` (if there is one) to your host before the first build.
- **Vercel:** import the project's repository; \`vercel.json\` is included.
${hasServerFiles
    ? '- This project has server code in `api/`, written for Vercel. Other hosts need that code adapted first.'
    : '- **Netlify:** import the repository; `netlify.toml` is included.\n- **Cloudflare Pages:** build command `npm run build`, output folder `dist`.'}

These files have not been tested on your account. Check the live address after the first build, including a page other than the home page.
`
}
