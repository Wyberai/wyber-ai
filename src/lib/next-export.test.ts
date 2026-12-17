import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { sanitizeFiles } from './sanitize-files'
import { toNextProject, nextExportBlocker } from './next-export'

export const SAMPLE = {
  'src/App.tsx': { content: "import { useState } from 'react'\nimport { Scissors } from 'lucide-react'\nimport { label } from './lib/label'\nexport default function App() {\n  const [n, setN] = useState(0)\n  return <main><Scissors /><h1>{label}</h1><button onClick={() => setN(n + 1)}>Booked {n}</button></main>\n}\n" },
  'src/lib/label.ts': { content: "export const label = import.meta.env.VITE_SHOP_NAME || (import.meta.env.DEV ? 'Dev salon' : 'Salon')\n" },
}
const files = () => sanitizeFiles(structuredClone(SAMPLE)) as Record<string, { content: string }>

describe('downloading as a Next.js project', () => {
  const out = toNextProject(files(), 'Salon')

  // Set NEXT_SAMPLE_OUT to write the converted sample to a folder and build it for real.
  if (process.env.NEXT_SAMPLE_OUT) {
    for (const [p, f] of Object.entries(out)) {
      const to = path.join(process.env.NEXT_SAMPLE_OUT, p)
      fs.mkdirSync(path.dirname(to), { recursive: true })
      fs.writeFileSync(to, f.content)
    }
  }

  it('keeps the screens and swaps the project around them', () => {
    expect(out['src/App.tsx']).toBeDefined()
    expect(Object.keys(out)).toEqual(expect.arrayContaining(['app/layout.tsx', 'app/[[...slug]]/page.tsx', 'app/[[...slug]]/app-shell.tsx', 'tsconfig.json', 'next.config.mjs', 'NEXTJS.md']))
    for (const gone of ['index.html', 'vite.config.ts', 'vite.config.js', 'src/main.tsx']) expect(out[gone]).toBeUndefined()
    const pkg = JSON.parse(out['package.json'].content)
    expect(pkg.scripts.build).toBe('next build')
    expect(pkg.dependencies.next).toBeTruthy()
    expect(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter(k => k === 'vite' || k.startsWith('@vitejs/'))).toEqual([])
  })
  it('renames browser settings', () => {
    expect(out['src/lib/label.ts'].content).toBe("export const label = process.env.NEXT_PUBLIC_SHOP_NAME || ((process.env.NODE_ENV !== 'production') ? 'Dev salon' : 'Salon')\n")
  })
  it('warns when the old entry wrapped the app', () => {
    const f = files()
    f['src/main.tsx'] = { content: 'import "./index.css"\nroot.render(<QueryProvider><BrowserRouter><App /></BrowserRouter></QueryProvider>)' }
    const converted = toNextProject(f, 'x')
    expect(converted['NEXTJS.md'].content).toContain('also used QueryProvider')
    expect(converted['app/[[...slug]]/client-app.tsx'].content).toContain('<BrowserRouter><App /></BrowserRouter>')
    expect(converted['app/layout.tsx'].content).toContain('import "../src/index.css"')
    // the standard entry needs nothing added by hand
    expect(out['NEXTJS.md'].content).not.toContain('Check this')
    expect(out['app/[[...slug]]/client-app.tsx'].content).toContain('<WyberErrorBoundary><App /></WyberErrorBoundary>')
  })
  it.each([
    [{}, 'no package.json'],
    [{ 'package.json': { content: '{"dependencies":{"next":"16"}}' } }, 'already uses'],
    [{ 'package.json': { content: '{}' } }, 'src/App'],
    [{ 'package.json': { content: '{}' }, 'src/App.tsx': { content: '' }, 'api/x.ts': { content: '' } }, 'server code'],
  ])('says why it cannot convert: %#', (input, reason) => {
    expect(nextExportBlocker(input as never)).toContain(reason)
  })
})
