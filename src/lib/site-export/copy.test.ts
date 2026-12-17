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
import { wordPressProject } from '../wordpress/to-project'
import { editableText, wordPressTheme } from './wordpress-theme'
import { vueSite } from './vue-project'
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

describe.skipIf(!CHROME)('copying a website with several pages', () => {
  it('brings every page, and the menu still moves between them on a computer and a phone', async () => {
    const p = (t: string) => [{ kind: 'p' as const, parts: [{ t }] }]
    const files = wordPressProject({
      name: 'Sweet Crumb', description: 'A bakery',
      pages: [{ slug: 'home', title: 'Welcome', blocks: p('Fresh bread daily.') }, { slug: 'our-story', title: 'Our story', blocks: p('We began with one oven.') }],
      posts: [{ slug: 'new-khari', title: 'New khari', blocks: p('Butter khari is back.'), date: '2026-11-02' }],
    })
    const res = await POST(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files: sanitizeFiles(readyForCapture(files)), projectId: 'pages' }) }))
    const { html } = await res.json() as { html: string }
    const capture = (await build({ entryPoints: ['src/lib/site-export/snapshot.ts'], bundle: true, write: false, format: 'iife', globalName: 'S' })).outputFiles[0].text
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: true })
    try {
      const page = await browser.newPage()
      await page.goto('about:blank')
      await page.addScriptTag({ content: `${capture};window.S = S` })
      const raw = await page.evaluate(h => (window as unknown as { S: { captureSnapshot: (x: string) => Promise<unknown> } }).S.captureSnapshot(h), html)
      const copy = cleanSnapshot(raw)
      // Every page, including a post reached only from the blog list. One header, one footer.
      for (const words of ['Fresh bread daily.', 'We began with one oven.', 'Butter khari is back.']) expect(copy.body).toContain(words)
      expect(copy.body.match(/<header/g)).toHaveLength(1)
      expect(copy.body.match(/<footer/g)).toHaveLength(1)
      expect(editableText(copy.body).texts).toContain('We began with one oven.')
      // COPY_OUT=<folder> also writes the real downloads, to try them in WordPress and Vue by hand.
      if (process.env.COPY_OUT) {
        for (const [kind, made] of [['theme/sweet-crumb', wordPressTheme('Sweet Crumb', copy, ownerOf(files))], ['vue', vueSite('Sweet Crumb', copy, ownerOf(files))]] as const) {
          for (const [name, text] of Object.entries(made)) {
            const at = `${process.env.COPY_OUT}/${kind}/${name}`
            fs.mkdirSync(at.slice(0, at.lastIndexOf('/')), { recursive: true })
            fs.writeFileSync(at, text)
          }
        }
      }

      const alone = await browser.newPage()
      await alone.setViewport({ width: 1200, height: 800 })
      await alone.setContent(`<style>${copy.css}</style>${copy.body}<script>${siteScript(ownerOf(files))}</script>`)
      const seen = () => alone.evaluate(() => document.querySelector<HTMLElement>('main')!.innerText)
      const go = async (href: string) => { await alone.click(`a[href="${href}"]`); await new Promise(r => setTimeout(r, 200)) }
      expect(await seen()).toContain('Fresh bread daily.')
      expect(await seen()).not.toContain('one oven')
      await go('#/our-story')
      expect(await seen()).toContain('We began with one oven.')
      expect(await seen()).not.toContain('Fresh bread daily.')
      await go('#/blog')
      await go('#/blog/new-khari')
      expect(await seen()).toContain('Butter khari is back.')
      await go('#/')
      expect(await seen()).toContain('Fresh bread daily.')

      // On a phone the menu is behind a button.
      await alone.setViewport({ width: 380, height: 700 })
      const menu = () => alone.evaluate(() => getComputedStyle(document.querySelector('nav')!).display)
      expect(await menu()).toBe('none')
      await alone.click('button[aria-expanded]')
      expect(await menu()).toBe('flex')
      await alone.click('button[aria-expanded]')
      expect(await menu()).toBe('none')
    } finally { await browser.close() }
  }, 180_000)
})
