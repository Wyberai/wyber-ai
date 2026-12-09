// @vitest-environment node
// Journey 5b in a real browser: the REAL "Take my business with me" / "Bring my data back" panel and the real client code, bundled and run in Chrome,
// pressed by the journey script, against a stand-in site. Skipped unless LOCAL_CHROME_PATH points at Chrome.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { build } from 'esbuild'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer, type Server } from 'node:http'
import JSZip from 'jszip'
import puppeteer, { type Browser } from 'puppeteer-core'
import { runExitClick } from '../../../scripts/journey-exit-click.mjs'
import { site } from './stand-in-site'

const chrome = process.env.LOCAL_CHROME_PATH
const maybe = chrome ? describe : describe.skip

maybe('journey 5b, exit and return in the browser', () => {
  let browser: Browser, dir: string, bundle = ''
  let server: Server, base = ''
  let current: ReturnType<typeof site>
  let listens = true

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'wyber-click-'))
    const entry = join(dir, 'entry.tsx')
    writeFileSync(entry, `import React from 'react'
import { createRoot } from 'react-dom/client'
import { ExitReturn } from '@/components/editor/ExitReturn'
window.addEventListener('wyber-open-supabase', () => {
  if (document.getElementById('panel')) return
  const el = document.createElement('div'); el.id = 'panel'; document.body.appendChild(el)
  createRoot(el).render(<ExitReturn projectId="p1" projectName="Journey Shop" />)
})`)
    const out = await build({ entryPoints: [entry], bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic', alias: { '@': resolve('src') }, nodePaths: [resolve('node_modules')], define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent' })
    bundle = out.outputFiles[0].text
    server = createServer(async (req, res) => {
      const url = req.url ?? '/'
      if (url.startsWith('/project/')) { res.setHeader('Content-Type', 'text/html'); res.end(`<!doctype html><body><h1>Editor</h1>${listens ? '<script src="/bundle.js"></script>' : ''}</body>`); return }
      if (url === '/bundle.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(bundle); return }
      const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer)
      const body = Buffer.concat(chunks).toString()
      if (url.startsWith('/api/export')) {
        const zip = new JSZip(); zip.file('package.json', '{}'); zip.file('WYBER_EXPORT.md', '# Journey Shop'); zip.file('.env.example', 'VITE_SUPABASE_URL=\n')
        res.setHeader('Content-Type', 'application/zip'); res.end(Buffer.from(await zip.generateAsync({ type: 'uint8array' }))); return
      }
      const answer = await current.fetchImpl(`https://site.test${url}`, { method: req.method, body: body || undefined })
      res.statusCode = answer.status; res.setHeader('Content-Type', answer.headers.get('Content-Type') ?? 'application/json'); res.end(Buffer.from(await answer.arrayBuffer()))
    })
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
    browser = await puppeteer.launch({ executablePath: chrome, headless: true })
  }, 60_000)
  afterAll(async () => { await browser?.close(); server?.close(); rmSync(dir, { recursive: true, force: true }) })

  const go = (seconds = 20) => runExitClick({ browser, base, cookie: 'c=1', projectId: 'p1', seconds })

  it('presses both buttons and the records come back', async () => {
    current = site(); listens = true
    const out = await go()
    expect(out.note).toMatch(/Bring my data back added the records/)
    expect(out.status).toBe('PASS')
    expect(current.rows()).toEqual([])
  }, 90_000)

  it('fails when the database refuses the records on the way back', async () => {
    current = site({ refuseRestore: true }); listens = true
    const out = await go(6)
    expect(out.status).toBe('FAIL')
    expect(out.note).toMatch(/back:/)
  }, 90_000)

  it('says it was not run, rather than passing, when the window never opens', async () => {
    current = site(); listens = false
    const out = await go(3)
    expect(out.status).toBe('SKIP')
  }, 90_000)
})
