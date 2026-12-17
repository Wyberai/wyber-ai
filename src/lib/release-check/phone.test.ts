// The phone app, run the way the editor's preview runs it, and used: mark a delivery with one tap, make the bills.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import puppeteer from 'puppeteer-core'
import { POST } from '@/app/api/rn-web-bundle/route'
import { renderMobileApp } from '../mobile-spec/render'
import { planMobile } from '../mobile-spec/plan'
import { normalizeModel } from '../app-spec/model'
import { CHROME } from './drive'

describe.skipIf(!CHROME)('a phone app that bills', () => {
  it('marks a delivery in one tap and makes the bill', async () => {
    const model = normalizeModel(JSON.parse(fs.readFileSync('src/lib/release-check/fixtures/tiffin.json', 'utf8')).model)
    const run = model.billRun!
    const [party, source, bills] = [run.party, run.source, run.bills].map(id => model.entities.find(e => e.id === id)!)
    const { files } = renderMobileApp(planMobile('A phone app for my tiffin service in Pune with monthly bills', { seed: '2' }), model)
    const res = await POST(new NextRequest('http://internal.invalid/api/rn-web-bundle', { method: 'POST', body: JSON.stringify({ files }) }))
    const out = await res.json() as { html?: string; error?: string }
    expect(out.error).toBeUndefined()
    const file = path.join(os.tmpdir(), 'wyber-release-check-phone.html')
    fs.writeFileSync(file, out.html!)
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: true })
    try {
      const page = await browser.newPage()
      await page.setViewport({ width: 390, height: 844 })
      const errors: string[] = []
      page.on('pageerror', e => errors.push(String(e).slice(0, 200)))
      await page.goto('file:///' + file.replace(/\\/g, '/'), { waitUntil: 'networkidle0', timeout: 60_000 })
      const wait = () => new Promise(r => setTimeout(r, 700))
      /** Presses the last thing on screen whose name or label starts with the words. */
      const press = async (words: string) => {
        const ok = await page.evaluate(w => {
          const all = [...document.querySelectorAll<HTMLElement>('[role="button"], [role="tab"], button, [tabindex="0"]')].filter(el => el.offsetParent !== null).reverse()
          const hit = all.find(el => ((el.getAttribute('aria-label') ?? '') || el.textContent || '').trim().toLowerCase().startsWith(w))
          hit?.click()
          return Boolean(hit)
        }, words.toLowerCase())
        await wait()
        return ok
      }
      const text = () => page.evaluate(() => document.body.innerText)
      await wait()
      await press('skip')
      expect(await press('load sample data'), await text()).toBe(true)
      expect(await press(source.label), await text()).toBe(true)
      expect(await text()).toContain('today. Tap to add one')
      if (!(await press(bills.label))) {
        if (!(await press('go back'))) await press('home')
        expect(await press(bills.label), await text()).toBe(true)
      }
      expect(await press("make this month's bills"), await text()).toBe(true)
      expect(await text()).toMatch(/bills? made|already billed/)
      expect(party.fields.some(f => f.id === run.rate)).toBe(true)
      expect(errors).toEqual([])
    } finally { await browser.close() }
  }, 180_000)
})
