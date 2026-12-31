// Loads a published page the way a visitor's browser would and reports the first thing that goes wrong.

/** What counts as broken: an uncaught error, or a page with nothing on it. */
export function verdict(errors: string[], textLength: number): string | null {
  const real = errors.map(e => e.replace(/^Uncaught\s+/i, '').trim()).filter(e => e && !/ResizeObserver loop|^Script error\.?$/i.test(e))
  if (real.length) return real[0].slice(0, 400)
  return textLength === 0 ? 'The page opened with nothing on it.' : null
}

export async function openAndWatch(html: string): Promise<string | null> {
  const chromium = await import('@sparticuz/chromium')
  const puppeteer = await import('puppeteer-core')
  const local = process.env.LOCAL_CHROME_PATH
  const browser = await puppeteer.default.launch({
    args: local ? [] : chromium.default.args,
    defaultViewport: { width: 390, height: 844 },
    executablePath: local || await chromium.default.executablePath(),
    headless: true,
  })
  try {
    const page = await browser.newPage()
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e instanceof Error ? e.message : String(e)))
    // Our own counters and alerts must not see this as a visitor, and nothing is ever sent from a form or a payment.
    await page.setRequestInterception(true)
    page.on('request', r => {
      if (/^https?:\/\/(www\.)?wyberai\.com\/api\//.test(r.url()) || r.method() !== 'GET') r.abort().catch(() => {})
      else r.continue().catch(() => {})
    })
    await page.setContent(html, { waitUntil: 'load', timeout: 15_000 })
    await page.waitForNetworkIdle({ idleTime: 500, timeout: 8_000 }).catch(() => {})
    await new Promise(r => setTimeout(r, 2_000))
    const length = await page.evaluate(() => (document.getElementById('root') || document.body).innerText.trim().length + document.querySelectorAll('canvas, img, video, iframe').length)
    return verdict(errors, length)
  } finally {
    await browser.close()
  }
}

/** Pictures of a page at phone and laptop width, for a person or a model to look at. Nothing is sent from the page. */
export async function photograph(html: string): Promise<{ width: number; jpeg: string }[]> {
  const chromium = await import('@sparticuz/chromium')
  const puppeteer = await import('puppeteer-core')
  const local = process.env.LOCAL_CHROME_PATH
  const browser = await puppeteer.default.launch({ args: local ? [] : chromium.default.args, executablePath: local || await chromium.default.executablePath(), headless: true })
  try {
    const out: { width: number; jpeg: string }[] = []
    for (const width of [390, 1280]) {
      const page = await browser.newPage()
      await page.setViewport({ width, height: width < 800 ? 844 : 800 })
      await page.setRequestInterception(true)
      page.on('request', r => {
        if (/^https?:\/\/(www\.)?wyberai\.com\/api\//.test(r.url()) || r.method() !== 'GET') r.abort().catch(() => {})
        else r.continue().catch(() => {})
      })
      await page.setContent(html, { waitUntil: 'load', timeout: 15_000 })
      await page.waitForNetworkIdle({ idleTime: 500, timeout: 8_000 }).catch(() => {})
      await new Promise(r => setTimeout(r, 1_500))
      out.push({ width, jpeg: Buffer.from(await page.screenshot({ type: 'jpeg', quality: 60 })).toString('base64') })
      await page.close()
    }
    return out
  } finally {
    await browser.close()
  }
}
