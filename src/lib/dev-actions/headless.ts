// The real headless browser behind "Run it in a real browser". Kept apart from browser-run.ts so the report logic can be tested without a browser.
import { MAX_CLICKS, RISKY, mayRequest, type Browse, type ViewReport } from './browser-run'
import { injectStorageShim } from '@/lib/published-app-sandbox'

const pause = (ms: number) => new Promise(r => setTimeout(r, ms))

export const headlessBrowse: Browse = async (html, width): Promise<ViewReport> => {
  const chromium = await import('@sparticuz/chromium')
  const puppeteer = await import('puppeteer-core')
  const local = process.env.LOCAL_CHROME_PATH
  const browser = await puppeteer.default.launch({
    args: local ? [] : chromium.default.args,
    defaultViewport: { width, height: 844 },
    executablePath: local || await chromium.default.executablePath(),
    headless: true,
  })
  try {
    const page = await browser.newPage()
    const errors: string[] = []
    page.on('pageerror', e => errors.push(String((e as Error).message ?? e)))
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_BLOCKED|net::/i.test(m.text())) errors.push(m.text()) })
    page.on('dialog', d => { void d.dismiss() })
    await page.setRequestInterception(true)
    page.on('request', r => { if (mayRequest(r.url())) r.continue().catch(() => {}); else r.abort().catch(() => {}) })
    // The same storage stand-in published apps get, so a page that saves things does not fail here for a reason a visitor would never meet.
    await page.setContent(injectStorageShim(html, {}), { waitUntil: 'load', timeout: 20_000 })
    await page.waitForNetworkIdle({ idleTime: 500, timeout: 8_000 }).catch(() => {})
    await pause(1500)
    const textLength = await page.evaluate(() => document.body.innerText.trim().length)
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)

    const broke: ViewReport['broke'] = []
    let clicked = 0
    for (let i = 0; i < MAX_CLICKS; i++) {
      // Counted before the press: an error thrown by the press itself arrives before the press returns.
      const before = errors.length
      const label = await page.evaluate((index: number, risky: string) => {
        const no = new RegExp(risky, 'i')
        const els = [...document.querySelectorAll<HTMLElement>('button, [role="button"], [role="tab"], nav a[href^="#"]')]
          .filter(el => el.offsetParent !== null && !(el as HTMLButtonElement).disabled && !(el.closest('form') && (el as HTMLButtonElement).type === 'submit') && !no.test((el.innerText || el.getAttribute('aria-label') || '')))
        const el = els[index]
        if (!el) return null
        const name = (el.innerText || el.getAttribute('aria-label') || 'a button').trim().slice(0, 40)
        el.click()
        return name || 'a button'
      }, i, RISKY.source)
      if (label === null) break
      clicked++
      await pause(350)
      const empty = await page.evaluate(() => document.body.innerText.trim().length < 20)
      if (errors.length > before) broke.push({ label, problem: errors[errors.length - 1] })
      else if (empty && textLength >= 20) { broke.push({ label, problem: 'The page went blank.' }); break }
    }
    return { width, textLength, scrollWidth, errors, clicked, broke }
  } finally {
    await browser.close()
  }
}
