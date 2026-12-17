// Two failures from the 35-item live test: an imported JavaScript project did not build, and "build exactly this" was ignored.
import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from '@/app/api/web-bundle/route'
import { findAppEntry, appExportOf } from './app-entry'
import { sanitizeFiles } from './sanitize-files'
import { isExactRequest } from './exact-request'

async function bundle(files: Record<string, string>) {
  const res = await POST(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files: sanitizeFiles(files), projectId: 'test' }) }))
  return await res.json() as { html?: string; error?: string }
}

const MAIN = "import { createRoot } from 'react-dom/client'\nimport App from './App.jsx'\ncreateRoot(document.getElementById('root')).render(<App />)\n"

describe('an imported project builds', () => {
  it.each([
    ['src/App.jsx with a list component', {
      'src/main.jsx': MAIN,
      'src/App.jsx': "import List from './List'\nexport default function App() { return <List title=\"Tea stall\" /> }\n",
      'src/List.jsx': "export default function List({ title }) { return <h1>{title}</h1> }\n",
    }],
    ['src/App.js written the older way', { 'src/App.js': "export default function App() { return <h1>Tea stall</h1> }\n" }],
    ['a named App', { 'src/App.jsx': "export function App() { return <h1>Tea stall</h1> }\n" }],
    ['only a start file that draws itself', { 'src/main.jsx': "import { createRoot } from 'react-dom/client'\ncreateRoot(document.getElementById('root')).render(<h1>Tea stall</h1>)\n" }],
    ['the Vite starter pictures', {
      'src/App.jsx': "import logo from './assets/react.svg'\nimport vite from '/vite.svg'\nexport default function App() { return <div>Tea stall<img src={logo} /><img src={vite} /></div> }\n",
    }],
  ])('%s', async (_name, files) => {
    const out = await bundle(files as Record<string, string>)
    expect(out.error).toBeUndefined()
    expect(out.html).toContain('Tea stall')
    expect(out.html).not.toContain('https://esm.sh/./')
  }, 30_000)

  it('never starts on one of our own files', () => {
    expect(findAppEntry({ '/src/wyber-ui.tsx': 'export const Button = 1', '/src/App.jsx': 'export default 1' })).toBe('/src/App.jsx')
    expect(findAppEntry({ '/src/data.ts': 'export const a = 1' })).toBe('')
    expect(appExportOf('const App = () => null\nexport default App')).toBe('default')
  })

  it('adds no stand-in files beside our connector code', () => {
    const out = sanitizeFiles({ 'src/App.jsx': 'export default function App() { return null }' })
    expect(Object.keys(out).filter(path => path.startsWith('src/lib/lib/'))).toEqual([])
  })
})

describe('"build exactly this" is taken at its word', () => {
  it.each([
    'Build exactly this and nothing else: one page with the heading Water jar orders, a name box, a quantity box, a Save button, and a list of saved orders below. No other pages or sections.',
    'Make only this: a login screen with two boxes and a button.',
    'build just what I listed. A shop page with three products and a cart.',
    'Create this exactly: a customer form with name and phone',
  ])('%s', prompt => expect(isExactRequest(prompt)).toBe(true))

  it.each([
    'build exactly this kind of website for my bakery',
    'make only the best shop app you can',
    'make a booking system, nothing else',
    'I want a website for my clinic with bookings, make it exactly right',
    'create a website like this one for my store',
    `Build exactly this: ${'a very long list of parts, '.repeat(90)}`,
  ])('not: %s', prompt => expect(isExactRequest(prompt)).toBe(false))
})
