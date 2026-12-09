import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { KITS, addKit, kitPath } from './connector-kits'
import { scanForExposedSecrets } from './security-scan'

const VALUES: Record<string, string> = {
  sentry: 'https://0123456789abcdef0123456789abcdef@o111.ingest.sentry.io/222',
  'google-analytics': 'G-AB12CD34EF',
  posthog: 'phc_Zk3Qp9Lm2Rt7Vx4Bn8Hc1Wd6Yf5Gj0Ss',
  'whatsapp-button': '+91 98450 12345',
}
const app = { 'src/App.tsx': 'export default function App() { return <h1>Rane Traders rice and grains</h1> }' }

describe('one-click connectors', () => {
  it('each adds its file and one import, without calling a secret scanner into alarm', () => {
    for (const k of KITS) {
      const r = addKit(app, k.id, VALUES[k.id])
      expect(r.ok, k.id).toBe(true)
      if (!r.ok) continue
      expect(Object.keys(r.written).sort(), k.id).toEqual(['src/App.tsx', kitPath(k.id)])
      expect(r.written['src/App.tsx']).toContain(`import './integrations/${k.id}'`)
      expect(scanForExposedSecrets(r.written).findings, k.id).toEqual([])
    }
  })
  it('refuses anything that is not the expected shape, including code', () => {
    for (const k of KITS) for (const bad of ['', 'abc', "'); alert(1) //", 'https://evil.com/x.js', '<script>', 'sk_' + 'live_a1b2c3d4e5f6g7h8i9j0']) expect(addKit(app, k.id, bad).ok, `${k.id} ${bad}`).toBe(false)
  })
  it('does not add itself twice, and refuses phone apps', () => {
    const first = addKit(app, 'sentry', VALUES.sentry)
    if (!first.ok) throw new Error(first.reason)
    const again = addKit({ ...app, ...first.written }, 'sentry', VALUES.sentry)
    expect(again.ok && Object.keys(again.written)).toEqual([kitPath('sentry')])
    expect(addKit({ 'src/App.tsx': "import { View } from 'react-native'" }, 'sentry', VALUES.sentry).ok).toBe(false)
  })
})

// The whole path: the preview's own bundler, then a real browser, watching what each connector actually asks for.
const run = process.env.LOCAL_CHROME_PATH ? describe : describe.skip
run('in a real browser', () => {
  it('each loads the right thing and the app still shows', async () => {
    const { POST } = await import('../app/api/web-bundle/route')
    const puppeteer = await import('puppeteer-core')
    let files: Record<string, string> = { ...app }
    for (const k of KITS) { const r = addKit(files, k.id, VALUES[k.id]); if (!r.ok) throw new Error(r.reason); files = { ...files, ...r.written } }
    const built = await (await POST(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files, projectId: 'kits' }) }))).json() as { html?: string; error?: string }
    expect(built.error).toBeFalsy()
    const browser = await puppeteer.default.launch({ executablePath: process.env.LOCAL_CHROME_PATH, headless: true })
    try {
      const page = await browser.newPage()
      const asked: string[] = []
      const errors: string[] = []
      page.on('pageerror', e => errors.push(String((e as Error).message)))
      await page.setRequestInterception(true)
      page.on('request', r => {
        const u = r.url()
        if (u === 'https://shop.test/') { void r.respond({ contentType: 'text/html', body: built.html! }); return }
        asked.push(u)
        // Nothing is really sent to any service: the scripts are answered empty. Everything else the preview page needs is let through.
        if (/sentry-cdn|googletagmanager|posthog/.test(u)) void r.respond({ contentType: 'application/javascript', body: '' })
        else void r.continue()
      })
      await page.goto('https://shop.test/', { waitUntil: 'load', timeout: 60_000 })
      await page.waitForFunction(() => document.body.innerText.includes('Rane Traders'), { timeout: 20_000 })
      expect(asked).toContain('https://js.sentry-cdn.com/0123456789abcdef0123456789abcdef.min.js')
      expect(asked).toContain('https://www.googletagmanager.com/gtag/js?id=G-AB12CD34EF')
      expect(asked).toContain('https://us-assets.i.posthog.com/static/array.js')
      expect(await page.$eval('#wyber-whatsapp', el => (el as HTMLAnchorElement).href)).toBe('https://wa.me/919845012345')
      expect(errors).toEqual([])
    } finally { await browser.close() }
  }, 120_000)
})
