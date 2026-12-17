// @vitest-environment node
// Every phone component, put on the home screen of a real built phone app, bundled by the in-app phone preview and opened in a browser.
// Needs LOCAL_CHROME_PATH and the internet. The bundling half runs everywhere.
import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { createServer } from 'node:http'
import { transformSync } from 'esbuild'
import { NATIVE_BLOCKS, addNativeBlock } from './native-blocks'
import { POST } from '@/app/api/rn-web-bundle/route'

const chrome = process.env.LOCAL_CHROME_PATH
const app = {
  'App.tsx': "import { View } from 'react-native'\nimport Home from './screens/Home'\nexport default function App() {\n  return <View style={{ flex: 1 }}><Home /></View>\n}\n",
  'screens/Home.tsx': "import { ScrollView, Text } from 'react-native'\nexport default function Home() {\n  return (\n    <ScrollView contentContainerStyle={{ padding: 16 }}>\n      <Text>Existing content</Text>\n    </ScrollView>\n  )\n}\n",
  'theme.ts': "export const theme = { bg: '#fff', surface: '#fff', border: '#ddd', text: '#111', accent: '#e8590c' }\n",
}

const withBlock = (id: string) => { const r = addNativeBlock(app, id); if (!r.ok) throw new Error(r.reason); return { ...app, ...r.written } }
const bundle = async (files: Record<string, string>) => (await (await POST(new NextRequest('http://internal.invalid/api/rn-web-bundle', { method: 'POST', body: JSON.stringify({ files, projectId: 'p' }) }))).json()) as { html?: string; error?: string }

describe('phone components', () => {
  it('are each valid code and land on the home screen', () => {
    expect(NATIVE_BLOCKS.length).toBeGreaterThanOrEqual(20)
    for (const b of NATIVE_BLOCKS) {
      const files = withBlock(b.id)
      expect(files['screens/Home.tsx']).toContain(`<${b.id} />`)
      for (const [path, source] of Object.entries(files)) expect(() => transformSync(source, { loader: path.endsWith('tsx') ? 'tsx' : 'ts' }), b.id + ' ' + path).not.toThrow()
    }
  })
  it('are not added twice, nor inside a sideways row', () => {
    expect(addNativeBlock(withBlock('RateUs'), 'RateUs').ok).toBe(false)
    expect(addNativeBlock({ 'App.tsx': '<ScrollView horizontal>\n</ScrollView>' }, 'RateUs').ok).toBe(false)
  })
  it.skipIf(!chrome)('all run together in the phone preview with no errors', async () => {
    let files: Record<string, string> = app
    for (const b of NATIVE_BLOCKS) { const r = addNativeBlock(files, b.id); if (!r.ok) throw new Error(r.reason); files = { ...files, ...r.written } }
    const built = await bundle(files)
    expect(built.error).toBeFalsy()
    const server = createServer((_q, res) => { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(built.html) })
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    const puppeteer = (await import('puppeteer-core')).default
    const browser = await puppeteer.launch({ executablePath: chrome, headless: true })
    try {
      const page = await browser.newPage()
      await page.setViewport({ width: 390, height: 844 })
      const errors: string[] = []
      page.on('pageerror', e => errors.push(String(e).slice(0, 200)))
      await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/`)
      await page.waitForFunction(() => document.body.innerText.includes('Existing content'), { timeout: 60_000 })
      await new Promise(r => setTimeout(r, 2500))
      const seen = await page.evaluate(() => document.body.innerText)
      for (const words of ['Welcome back', 'How was your visit?', 'Order placed', 'Early offer ends in']) expect(seen).toContain(words)
      if (process.env.GALLERY_SHOTS) await page.screenshot({ path: `${process.env.GALLERY_SHOTS}/phone.jpg`, type: 'jpeg', quality: 70 })
      expect(errors).toEqual([])
    } finally { await browser.close(); server.close() }
  }, 120_000)
})
