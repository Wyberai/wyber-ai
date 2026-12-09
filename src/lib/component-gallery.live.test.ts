// @vitest-environment node
// Every gallery option, built by the same bundler as the editor preview and opened in a real browser. Fails on any script error or empty page.
// Needs LOCAL_CHROME_PATH and the internet (the preview loads React from esm.sh), so it is skipped otherwise.
// GALLERY_SHOTS=<folder> also saves a picture of each.
import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { writeFileSync, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { GALLERY, previewFilesFor } from './component-gallery'
import { POST } from '@/app/api/web-bundle/route'

const chrome = process.env.LOCAL_CHROME_PATH
const only = process.env.GALLERY_ONLY?.split(',')

describe.skipIf(!chrome)('the gallery in a real browser', () => {
  it('shows every option with no errors', async () => {
    const options = only ? GALLERY.filter(o => only.includes(o.id)) : GALLERY
    const pages: Record<string, string> = {}
    for (const option of options) {
      const res = await POST(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files: previewFilesFor(option), projectId: 'gallery' }) }))
      const built = await res.json() as { html: string; error?: string }
      expect(built.error, option.id).toBeFalsy()
      pages['/' + option.id] = built.html
    }
    const server = createServer((req, res) => { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(pages[req.url ?? ''] ?? '') })
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    const puppeteer = (await import('puppeteer-core')).default
    const browser = await puppeteer.launch({ executablePath: chrome, headless: true, protocolTimeout: 120_000 })
    const shots = process.env.GALLERY_SHOTS
    if (shots) mkdirSync(shots, { recursive: true })
    const failures: string[] = []
    const queue = [...options]
    const worker = async () => {
      const page = await browser.newPage()
      await page.setViewport({ width: 1100, height: 720 })
      let errors: string[] = []
      page.on('pageerror', e => errors.push(String(e).slice(0, 160)))
      page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource|cdn.tailwindcss/i.test(m.text())) errors.push(m.text().slice(0, 160)) })
      for (let option = queue.shift(); option; option = queue.shift()) {
        errors = []
        try {
          await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/${option.id}`, { waitUntil: 'load', timeout: 45_000 })
          await page.waitForFunction(() => (document.getElementById('root')?.querySelector('main')?.children.length ?? 0) > 0, { timeout: 30_000 })
          await new Promise(r => setTimeout(r, 2300))
          const state = await page.evaluate(() => {
            const main = document.querySelector('main')!
            const box = main.children[0].getBoundingClientRect()
            const overlay = document.getElementById('wyber-error')
            return { height: box.height, shown: !!overlay && getComputedStyle(overlay).display !== 'none' ? overlay.textContent ?? '' : '' }
          })
          if (state.shown) errors.push(state.shown.slice(0, 160))
          if (state.height < 8 && !['BookingBar'].includes(option.id)) errors.push('empty: nothing visible')
          if (shots) await page.screenshot({ path: `${shots}/${option.id}.jpg`, type: 'jpeg', quality: 60 })
        } catch (e) { errors.push(String(e).slice(0, 160)) }
        if (errors.length) failures.push(`${option.id}: ${errors[0]}`)
      }
      await page.close()
    }
    // Hidden tabs run animations slowly, so pictures are taken one tab at a time.
    try { await Promise.all(Array.from({ length: shots ? 1 : 4 }, worker)) }
    finally { await browser.close(); server.close() }
    if (shots) writeFileSync(`${shots}/failures.txt`, failures.join('\n'))
    expect(failures).toEqual([])
  }, 900_000)
})
