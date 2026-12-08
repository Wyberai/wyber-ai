// The real copy, taken in a real browser from a generated website: its buttons still lead somewhere.
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { build } from 'esbuild'
import puppeteer from 'puppeteer-core'
import { POST } from '@/app/api/web-bundle/route'
import { sanitizeFiles } from '../sanitize-files'
import { renderWebsite } from '../website-spec/render'
import { CHROME } from '../release-check/drive'
import { cleanSnapshot, ownerOf, siteScript } from './clean'
import { readyForCapture } from './snapshot'

describe.skipIf(!CHROME)('copying a generated website', () => {
  it('keeps its words, its look and where its buttons lead', async () => {
    const saved = JSON.parse(fs.readFileSync('src/lib/release-check/fixtures/bakery-site.json', 'utf8')) as { site: Parameters<typeof renderWebsite> }
    const files = renderWebsite(...saved.site).files
    const res = await POST(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files: sanitizeFiles(readyForCapture(files)), projectId: 'copy' }) }))
    const { html } = await res.json() as { html: string }
    const capture = (await build({ entryPoints: ['src/lib/site-export/snapshot.ts'], bundle: true, write: false, format: 'iife', globalName: 'S' })).outputFiles[0].text
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: true })
    try {
      const page = await browser.newPage()
      await page.goto('about:blank')
      await page.addScriptTag({ content: `${capture};window.S = S` })
      const raw = await page.evaluate(h => (window as unknown as { S: { captureSnapshot: (x: string) => Promise<unknown> } }).S.captureSnapshot(h), html)
      const copy = cleanSnapshot(raw)
      expect(copy.body).toContain('<h1')
      expect(copy.css).toMatch(/\.flex\s*\{/)
      expect(copy.body).not.toContain('मराठी</button>')
      expect(copy.body).toContain('data-go="https://wa.me/919000000001')
      // The copy, opened on its own with only the small script: pressing the button goes to WhatsApp.
      const alone = await browser.newPage()
      const went: string[] = []
      await alone.setRequestInterception(true)
      alone.on('request', r => { if (r.url().startsWith('https://wa.me/')) { went.push(r.url()); void r.abort() } else void r.continue() })
      await alone.setContent(`${copy.body}<script>${siteScript(ownerOf(files))}</script>`)
      await alone.evaluate(() => document.querySelector<HTMLElement>('[data-go]')!.click())
      await new Promise(r => setTimeout(r, 1000))
      expect(went[0]).toContain('wa.me/919000000001')
    } finally { await browser.close() }
  }, 180_000)
})
