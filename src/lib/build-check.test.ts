import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { checkBuild, fixPrompt, type Bundle } from './build-check'
import { headlessBrowse } from './dev-actions/headless'
import type { Browse } from './dev-actions/browser-run'

const quiet: Browse = async (_h, width) => ({ width, textLength: 300, scrollWidth: width, errors: [], clicked: 1, broke: [] })

describe('check after a build', () => {
  it('reports a build that does not compile without opening a browser', async () => {
    let opened = false
    const r = await checkBuild({ 'a': 'x' }, async () => ({ error: 'Unexpected token' }), async (h, w) => { opened = true; return quiet(h, w) })
    expect(r.ok).toBe(false)
    expect(r.problems[0].title).toBe('The app does not build')
    expect(opened).toBe(false)
  })
  it('is quiet about a healthy app', async () => {
    expect(await checkBuild({ a: 'x' }, async () => ({ html: '<html></html>' }), quiet)).toEqual({ ok: true, problems: [] })
  })
  it('turns problems into a chat message', () => {
    expect(fixPrompt([{ title: 'Blank page', detail: 'No text' }])).toContain('- Blank page: No text')
  })
})

// The real path: the preview's own bundler, then a real browser.
const run = process.env.LOCAL_CHROME_PATH ? describe : describe.skip
run('check after a build, end to end', () => {
  const bundle: Bundle = async files => {
    const { POST } = await import('../app/api/web-bundle/route')
    return (await POST(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files, projectId: 'build-check' }) }))).json()
  }
  it('passes a working app', async () => {
    const r = await checkBuild({ 'src/App.tsx': "import { useState } from 'react'\nexport default function App() { const [n, set] = useState(0); return <div><h1>Clinic appointments for today</h1><button onClick={() => set(n + 1)}>Count {n}</button></div> }" }, bundle, headlessBrowse)
    expect(r).toEqual({ ok: true, problems: [] })
  }, 120_000)
  it('catches an app that crashes when it opens', async () => {
    const r = await checkBuild({ 'src/App.tsx': "export default function App() { const rows: any = undefined; return <ul>{rows.map((x: string) => <li key={x}>{x}</li>)}</ul> }" }, bundle, headlessBrowse)
    expect(r.ok).toBe(false)
    console.log('crash case found:', r.problems.map(p => p.title).join(' | '))
  }, 120_000)
})
