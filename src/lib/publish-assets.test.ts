import { describe, it, expect } from 'vitest'
import { keepAssets, type AssetStore } from './publish-assets'

const BASE = 'https://build.test/preview/abc'
const HTML = `<script type="module" src="${BASE}/assets/index-1.js"></script><link href="${BASE}/assets/index-1.css">`
const files: Record<string, string> = { 'index-1.js': 'import("./chunk-2.js"); const s = "./not-there.png"', 'chunk-2.js': 'export default 1', 'index-1.css': 'a{background:url(./bg.webp)}', 'bg.webp': 'img' }
const get = (have: Record<string, string>) => (async (u: string) => { const t = have[String(u).split('/').pop()!]; return new Response(t ?? 'no', { status: t === undefined ? 404 : 200 }) }) as unknown as typeof fetch
const store = (saved: string[], fail = false): AssetStore => ({
  upload: async path => { saved.push(path); return { error: fail ? { message: 'full' } : null } },
  getPublicUrl: path => ({ data: { publicUrl: `https://store.test/public/${path}` } }),
})

describe('keeping a published app’s files', () => {
  it('copies what the page names and what those files load, and points the page at the copies', async () => {
    const saved: string[] = []
    const out = await keepAssets(store(saved), 'p1', HTML, BASE, get(files))
    expect(out).toContain('src="https://store.test/public/p1/assets/index-1.js"')
    expect(out).not.toContain('build.test')
    expect(saved.sort()).toEqual(['p1/assets/bg.webp', 'p1/assets/chunk-2.js', 'p1/assets/index-1.css', 'p1/assets/index-1.js'])
  })
  it('leaves the page as it was when a file it names is missing or cannot be saved', async () => {
    const { 'index-1.css': _gone, ...missing } = files
    expect(await keepAssets(store([]), 'p1', HTML, BASE, get(missing))).toBe(HTML)
    expect(await keepAssets(store([], true), 'p1', HTML, BASE, get(files))).toBe(HTML)
  })
})
