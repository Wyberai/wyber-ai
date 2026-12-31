// A picture of a page built from the project's own code, taken in a headless browser on the server.
// That code is the customer's, so the browser may only fetch what a normal page needs (scripts and styles from the usual CDNs,
// pictures from public https addresses). Anything else is refused: it cannot reach internal addresses or call other services.

const CDN_HOSTS = ['esm.sh', 'cdn.tailwindcss.com', 'cdn.jsdelivr.net', 'unpkg.com', 'cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com']
const MEDIA_TYPES = new Set(['image', 'media', 'font'])

export const isIpOrLocal = (host: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':') || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')

export function allowRequest(rawUrl: string, resourceType: string): boolean {
  if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:') || rawUrl === 'about:blank') return true
  let u: URL
  try { u = new URL(rawUrl) } catch { return false }
  if (u.protocol !== 'https:') return false
  const host = u.hostname.toLowerCase()
  if (CDN_HOSTS.some(h => host === h || host.endsWith('.' + h))) return true
  // Pictures, fonts and video from any public address.
  if (MEDIA_TYPES.has(resourceType) && !isIpOrLocal(host)) return true
  return false
}

export async function captureHtml(html: string): Promise<Buffer> {
  const chromium = await import('@sparticuz/chromium')
  const puppeteer = await import('puppeteer-core')
  const browser = await puppeteer.default.launch({
    args: chromium.default.args,
    defaultViewport: { width: 1280, height: 800 },
    executablePath: await chromium.default.executablePath(),
    headless: true,
  })
  try {
    const page = await browser.newPage()
    await page.setRequestInterception(true)
    page.on('request', r => { if (allowRequest(r.url(), r.resourceType())) void r.continue(); else void r.abort('blockedbyclient') })
    page.on('dialog', d => void d.dismiss())
    await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: 20_000 })
    await page.waitForFunction(() => (document.getElementById('root')?.children.length ?? 0) > 0, { timeout: 20_000 }).catch(() => {})
    await new Promise(r => setTimeout(r, 2500))
    const shot = await page.screenshot({ type: 'jpeg', quality: 72, clip: { x: 0, y: 0, width: 1280, height: 720 } })
    return Buffer.from(shot)
  } finally {
    await browser.close()
  }
}
