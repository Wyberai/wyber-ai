import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { NextRequest } from 'next/server'
import puppeteer from 'puppeteer-core'
import { POST } from '@/app/api/web-bundle/route'
import { sanitizeFiles } from '../sanitize-files'
import { CHROME } from '../release-check/drive'
import { fromRest, parseWxr, toBlocks } from './read'
import { wordPressProject } from './to-project'

const item = (type: string, status: string, title: string, slug: string, content: string) =>
  `<item><title><![CDATA[${title}]]></title><content:encoded><![CDATA[${content}]]></content:encoded><wp:post_name><![CDATA[${slug}]]></wp:post_name><wp:post_type><![CDATA[${type}]]></wp:post_type><wp:status><![CDATA[${status}]]></wp:status><wp:post_date><![CDATA[2026-11-02 10:00:00]]></wp:post_date></item>`
const WXR = `<?xml version="1.0"?><rss version="2.0" xmlns:wp="http://wordpress.org/export/1.2/"><channel><title>Sharma Sweets</title><description>Sweets in Nagpur</description>
${item('page', 'publish', 'Home', 'home', '<!-- wp:paragraph --><p>Fresh <a href="https://wa.me/919000000001">orange barfi</a> &amp; more</p><!-- /wp:paragraph -->[vc_row][/vc_row]<h2>What we make</h2><ul><li>Barfi</li><li>Peda</li></ul><img src="https://old.example.com/a.jpg" alt="Shop">')}
${item('page', 'publish', 'Visit us', 'visit', 'Near the station.\n\nOpen daily.<script>alert(1)</script><a href="javascript:alert(2)">bad</a>')}
${item('page', 'draft', 'Secret', 'secret', '<p>not published</p>')}
${item('post', 'publish', 'Diwali boxes', 'diwali', '<p>Order early.</p>')}
</channel></rss>`

describe('reading a WordPress site', () => {
  const site = parseWxr(WXR)
  it('takes published pages and posts, with their words, lists, links and pictures', () => {
    expect(site.name).toBe('Sharma Sweets')
    expect(site.pages.map(p => p.title)).toEqual(['Home', 'Visit us'])
    expect(site.posts.map(p => p.title)).toEqual(['Diwali boxes'])
    expect(site.pages[0].blocks.map(b => b.kind)).toEqual(['p', 'h2', 'ul', 'img'])
    expect(JSON.stringify(site.pages[0].blocks[0])).toContain('https://wa.me/919000000001')
    expect(JSON.stringify(site.pages[0].blocks)).toContain('& more')
  })
  it('brings no script, no javascript link, no shortcode and nothing unpublished', () => {
    const all = JSON.stringify(site)
    for (const bad of ['alert(', 'javascript:', 'vc_row', 'not published']) expect(all).not.toContain(bad)
    expect(site.pages[1].blocks).toHaveLength(2)
  })
  it('refuses a file that is not an export', () => expect(() => parseWxr('<html></html>')).toThrow(/not a WordPress export/))
  it('reads the same shape from the REST address, in menu order', () => {
    const got = fromRest({ name: 'A &amp; B' }, [{ title: { rendered: 'Two' }, menu_order: 2 }, { title: { rendered: 'One' }, menu_order: 1 }], [])
    expect(got.name).toBe('A & B')
    expect(got.pages.map(p => p.title)).toEqual(['One', 'Two'])
  })
  it('treats tag-like text as text', () => expect(JSON.stringify(toBlocks('<p>1 &lt;script&gt; 2</p>'))).toContain('1 <script> 2'))
})

describe.skipIf(!CHROME)('the imported website', () => {
  it('builds, shows its pages and moves between them', async () => {
    const files = Object.fromEntries(Object.entries(wordPressProject(parseWxr(WXR))).map(([p, f]) => [p, f.content]))
    const res = await POST(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files: sanitizeFiles(files), projectId: 'wp' }) }))
    const out = await res.json() as { html?: string; error?: string }
    expect(out.error).toBeUndefined()
    const file = path.join(os.tmpdir(), 'wyber-wp-import.html')
    fs.writeFileSync(file, out.html!)
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: true })
    try {
      const page = await browser.newPage()
      const errors: string[] = []
      page.on('pageerror', e => errors.push(String(e)))
      await page.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'networkidle0', timeout: 60_000 })
      const text = () => page.evaluate(() => document.body.innerText)
      expect(await text()).toContain('What we make')
      await page.evaluate(() => ([...document.querySelectorAll('a')].find(a => a.textContent === 'Visit us') as HTMLElement).click())
      await new Promise(r => setTimeout(r, 300))
      expect(await text()).toContain('Near the station.')
      await page.evaluate(() => { window.location.hash = '#/blog' })
      await new Promise(r => setTimeout(r, 300))
      expect(await text()).toContain('Diwali boxes')
      expect(errors).toEqual([])
    } finally { await browser.close() }
  }, 180_000)
})

describe("WordPress's own placeholders", () => {
  const sample = { slug: 'sample-page', title: { rendered: 'Sample Page' }, content: { rendered: '<p>This is an example page. It&#8217;s different from a blog post because it stays in one place.</p>' } }
  const hello = { slug: 'hello-world', title: { rendered: 'Hello world!' }, content: { rendered: '<p>Welcome to WordPress. This is your first post. Edit or delete it, then start writing!</p>' } }
  const story = { slug: 'our-story', title: { rendered: 'Our story' }, content: { rendered: '<p>We began with one oven.</p>' } }

  it('are left behind when the owner has their own pages', () => {
    const site = fromRest({ name: 'Sweet Crumb' }, [sample, story], [hello])
    expect(site.pages.map(p => p.slug)).toEqual(['our-story'])
    expect(site.posts).toEqual([])
  })
  it('stay if the owner rewrote them, or if there is nothing else', () => {
    const rewritten = { ...sample, content: { rendered: '<p>Our shop opens at seven.</p>' } }
    expect(fromRest({}, [rewritten, story], []).pages).toHaveLength(2)
    expect(fromRest({}, [sample], [hello]).pages).toHaveLength(1)
  })
})
