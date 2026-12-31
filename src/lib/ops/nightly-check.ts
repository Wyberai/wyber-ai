// Loads a published page the way a visitor's browser would and reports the first thing that goes wrong.
import type { Page } from 'puppeteer-core'
import { isIpOrLocal } from '@/lib/screenshot-html'

/** What counts as broken: an uncaught error, or a page with nothing on it. */
export function verdict(errors: string[], textLength: number): string | null {
  const real = errors.map(e => e.replace(/^Uncaught\s+/i, '').trim()).filter(e => e && !/ResizeObserver loop|^Script error\.?$/i.test(e))
  if (real.length) return real[0].slice(0, 400)
  return textLength === 0 ? 'The page opened with nothing on it.' : null
}

/** The page is the customer's code on our server: it may read public https addresses and nothing else, and sends nothing. */
export function mayLoad(rawUrl: string, method: string): boolean {
  if (method !== 'GET') return false
  if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:') || rawUrl === 'about:blank') return true
  let u: URL
  try { u = new URL(rawUrl) } catch { return false }
  const host = u.hostname.toLowerCase().replace(/\.$/, '')
  if (u.protocol !== 'https:' || isIpOrLocal(host)) return false
  // Our own counters and alerts must not see this as a visitor.
  return !(/^(www\.)?wyberai\.com$/.test(host) && u.pathname.startsWith('/api/'))
}

/** Puppeteer's defaults for this Chrome switch the browser's own protections off; a customer's page keeps them. */
const UNSAFE = ['--disable-web-security', '--allow-running-insecure-content', '--disable-site-isolation-trials']

async function openBrowser() {
  const chromium = await import('@sparticuz/chromium')
  const puppeteer = await import('puppeteer-core')
  const local = process.env.LOCAL_CHROME_PATH
  return puppeteer.default.launch({
    args: local ? [] : chromium.default.args.filter(a => !UNSAFE.includes(a)),
    executablePath: local || await chromium.default.executablePath(),
    headless: true,
  })
}

/**
 * Opens the page at its own published address, so that saved data and page routes work as they do for a visitor. The address
 * is answered from the stored copy; nothing is fetched from it. Says afterwards whether anything was refused.
 */
async function load(page: Page, html: string, url: string): Promise<() => boolean> {
  let refused = false
  await page.setRequestInterception(true)
  page.on('request', r => {
    if (r.isNavigationRequest() && r.url() === url && r.method() === 'GET') r.respond({ status: 200, contentType: 'text/html; charset=utf-8', body: html }).catch(() => {})
    else if (mayLoad(r.url(), r.method())) r.continue().catch(() => {})
    else { refused = true; r.abort().catch(() => {}) }
  })
  await page.goto(url, { waitUntil: 'load', timeout: 15_000 })
  await page.waitForNetworkIdle({ idleTime: 500, timeout: 8_000 }).catch(() => {})
  return () => refused
}

const OWN_REFUSAL = /Failed to fetch|NetworkError|Load failed|ERR_BLOCKED/i
const ANY_ADDRESS = 'https://wyberai.com/app/check'

export async function openAndWatch(html: string, url: string = ANY_ADDRESS): Promise<string | null> {
  const browser = await openBrowser()
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 390, height: 844 })
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e instanceof Error ? e.message : String(e)))
    const refused = await load(page, html, url)
    await new Promise(r => setTimeout(r, 2_000))
    const length = await page.evaluate(() => (document.getElementById('root') || document.body).innerText.trim().length + document.querySelectorAll('canvas, img, video, iframe').length)
    // A request we stopped ourselves is not the app's fault.
    return verdict(refused() ? errors.filter(e => !OWN_REFUSAL.test(e)) : errors, length)
  } finally {
    await browser.close()
  }
}

/** Pictures of a page at phone and laptop width, for a person or a model to look at. Nothing is sent from the page. */
export async function photograph(html: string, url: string = ANY_ADDRESS): Promise<{ width: number; jpeg: string }[]> {
  const browser = await openBrowser()
  try {
    const out: { width: number; jpeg: string }[] = []
    for (const width of [390, 1280]) {
      const page = await browser.newPage()
      await page.setViewport({ width, height: width < 800 ? 844 : 800 })
      await load(page, html, url)
      await new Promise(r => setTimeout(r, 1_500))
      out.push({ width, jpeg: Buffer.from(await page.screenshot({ type: 'jpeg', quality: 60 })).toString('base64') })
      await page.close()
    }
    return out
  } finally {
    await browser.close()
  }
}
