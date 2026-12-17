// @vitest-environment node
// Every gallery option, built by the same bundler as the editor preview and opened in a real browser. Fails on any script error or empty page.
// Needs LOCAL_CHROME_PATH and the internet (the preview loads React from esm.sh), so it is skipped otherwise.
// GALLERY_SHOTS=<folder> also saves a picture of each.
import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { GALLERY, previewFilesFor, defaultLook, defaultDevice, frameOf, type PreviewMode } from './component-gallery'
import { POST } from '@/app/api/web-bundle/route'

const chrome = process.env.LOCAL_CHROME_PATH
const only = process.env.GALLERY_ONLY?.split(',')
// GALLERY_MODE=light|dark and GALLERY_WIDTH=<px> choose how each design is shown; the picture is always 16:10 (what the list shows).
const modeEnv = process.env.GALLERY_MODE
const widthEnv = Number(process.env.GALLERY_WIDTH) || 0
const lookOf = (o: (typeof GALLERY)[number]) => (modeEnv === 'light' || modeEnv === 'dark' ? { palette: 'paper', mode: modeEnv as PreviewMode } : defaultLook(o))
const widthOf = (o: (typeof GALLERY)[number]) => widthEnv || (defaultDevice(o) === 'phone' ? 390 : 0) || (frameOf(o) === 'piece' ? 720 : 1280)

describe.skipIf(!chrome)('the gallery in a real browser', () => {
  it('shows every option with no errors', async () => {
    const done = process.env.GALLERY_SHOTS && process.env.GALLERY_SKIP_DONE ? new Set(existsSync(process.env.GALLERY_SHOTS) ? readdirSync(process.env.GALLERY_SHOTS).map(f => f.replace(/.jpg$/, '')) : []) : new Set<string>()
    const options = (only ? GALLERY.filter(o => only.includes(o.id)) : GALLERY).filter(o => !done.has(o.id))
    const pages: Record<string, string> = {}
    for (const option of options) {
      const res = await POST(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files: previewFilesFor(option, lookOf(option)), projectId: 'gallery' }) }))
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
    const overflow: string[] = []
    const queue = [...options]
    const worker = async () => {
      const page = await browser.newPage()
      const dpr = Number(process.env.GALLERY_DPR) || 1
      let errors: string[] = []
      page.on('pageerror', e => errors.push(String(e).slice(0, 160)))
      page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource|cdn.tailwindcss/i.test(m.text())) errors.push(m.text().slice(0, 160)) })
      for (let option = queue.shift(); option; option = queue.shift()) {
        errors = []
        const vw = widthOf(option)
        await page.setViewport({ width: vw, height: Math.round(vw * 0.625), deviceScaleFactor: dpr })
        try {
          await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/${option.id}`, { waitUntil: 'load', timeout: 45_000 })
          await page.waitForFunction(() => (document.getElementById('root')?.querySelector('main')?.children.length ?? 0) > 0, { timeout: 30_000 })
          await new Promise(r => setTimeout(r, 1500))
          // Scroll-revealed designs only show when they are scrolled into view, so walk down the page and back up before looking.
          await page.evaluate(async () => { const h = document.documentElement.scrollHeight; for (let y = 0; y < h; y += Math.max(300, innerHeight / 2)) { scrollTo(0, y); await new Promise(r => setTimeout(r, 140)) } scrollTo(0, 0) })
          await new Promise(r => setTimeout(r, 1500))
          const state = await page.evaluate(() => {
            const main = document.querySelector('main')!
            const box = main.children[0].getBoundingClientRect()
            const overlay = document.getElementById('wyber-error')
            let l = 1e9, t = 1e9, r = 0, b = 0
            main.children[0].querySelectorAll('*').forEach(e => { const q = e.getBoundingClientRect(); const cs = getComputedStyle(e); if (q.width < 2 || q.height < 2 || cs.visibility === 'hidden' || cs.display === 'none' || cs.opacity === '0') return; const own = [...e.childNodes].some(n => n.nodeType === 3 && (n.textContent ?? '').trim()); const paints = own || /^(IMG|SVG|CANVAS|VIDEO|INPUT|BUTTON|TEXTAREA|SELECT)$/i.test(e.tagName) || cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || cs.backgroundImage !== 'none' || parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderBottomWidth) > 0 || cs.boxShadow !== 'none'; if (!paints) return; l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom) })
            if (l > r) { l = box.left; t = box.top; r = box.right; b = box.bottom }
            return { ox: document.documentElement.scrollWidth > window.innerWidth + 1, x: l, y: t, w: r - l, h: b - t, height: box.height, shown: !!overlay && getComputedStyle(overlay).display !== 'none' ? overlay.textContent ?? '' : '' }
          })
          if (state.ox) overflow.push(option.id)
          if (state.shown) errors.push(state.shown.slice(0, 160))
          if (state.height < 8 && !['BookingBar'].includes(option.id)) errors.push('empty: nothing visible')
          if (shots) {
            await page.screenshot({ path: shots + '/' + option.id + '.jpg', type: 'jpeg', quality: 78 })
          }
        } catch (e) { errors.push(String(e).slice(0, 160)) }
        if (errors.length) failures.push(`${option.id}: ${errors[0]}`)
      }
      await page.close()
    }
    // Hidden tabs run animations slowly, so pictures are taken one tab at a time.
    try { await Promise.all(Array.from({ length: Number(process.env.GALLERY_WORKERS) || (shots ? 1 : 4) }, worker)) }
    finally { await browser.close(); server.close() }
    if (shots) { writeFileSync(`${shots}/failures.txt`, failures.join('\n')); writeFileSync(`${shots}/overflow.txt`, overflow.join('\n')) }
    expect(failures).toEqual([])
  }, 900_000)
})
