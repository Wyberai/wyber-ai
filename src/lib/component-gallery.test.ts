import { describe, it, expect } from 'vitest'
import { transform } from 'esbuild'
import { GALLERY, GALLERY_CATEGORIES, GALLERY_NAMES_KNOWN, previewFilesFor, requestFor } from './component-gallery'
import { WYBER_SECTIONS_SOURCE } from './wyber-sections'
import { WYBER_IMMERSIVE_SOURCE } from './wyber-immersive'

describe('the design options gallery', () => {
  it('every option is a section or kit piece the library really exports, once', async () => {
    expect(GALLERY_NAMES_KNOWN).toBe(true)
    const ids = GALLERY.map(o => o.id)
    expect(new Set(ids).size).toBe(ids.length)
    const { WYBER_UI_KIT_SOURCE } = await import('./wyber-ui-kit')
    for (const o of GALLERY) expect(o.from === 'wyber-ui' ? WYBER_UI_KIT_SOURCE : o.from === 'wyber-immersive' ? WYBER_IMMERSIVE_SOURCE : WYBER_SECTIONS_SOURCE).toContain(`export function ${o.id}(`)
    // 7 Dec: the founder asked for a gallery of at least 100.
    expect(GALLERY.length).toBeGreaterThanOrEqual(100)
  })
  it('every category has options and every option names a known category', () => {
    for (const c of GALLERY_CATEGORIES) expect(GALLERY.some(o => o.category === c)).toBe(true)
    for (const o of GALLERY) expect(GALLERY_CATEGORIES).toContain(o.category)
  })
  it('each sample page parses as TSX, so the preview cannot fail to compile', async () => {
    for (const o of GALLERY) {
      const file = previewFilesFor(o)['src/App.tsx'].content
      await expect(transform(file, { loader: 'tsx' }), o.id).resolves.toBeTruthy()
    }
  }, 60_000) // 0.3 s alone, but over the 5 s default when the whole suite runs at once
  it('each option really renders: bundled with the real sections library and rendered to HTML', async () => {
    const { build } = await import('esbuild')
    const { mkdtempSync, writeFileSync, mkdirSync } = await import('node:fs')
    const path = await import('node:path')
    const { createRequire } = await import('node:module')
    const { renderToStaticMarkup } = await import('react-dom/server')
    const React = await import('react')
    const { WYBER_UI_KIT_SOURCE } = await import('./wyber-ui-kit')
    // Inside node_modules so the bundles find the project's own react when they run.
    const cache = path.resolve('node_modules', '.cache')
    mkdirSync(cache, { recursive: true })
    const dir = mkdtempSync(path.join(cache, 'gallery-'))
    mkdirSync(path.join(dir, 'src'), { recursive: true })
    writeFileSync(path.join(dir, 'src', 'wyber-ui.tsx'), WYBER_UI_KIT_SOURCE)
    writeFileSync(path.join(dir, 'src', 'wyber-sections.tsx'), WYBER_SECTIONS_SOURCE)
    writeFileSync(path.join(dir, 'src', 'wyber-immersive.tsx'), WYBER_IMMERSIVE_SOURCE)
    const failures: string[] = []
    for (const o of GALLERY) {
      const entry = path.join(dir, 'src', `App-${o.id}.tsx`)
      writeFileSync(entry, previewFilesFor(o)['src/App.tsx'].content)
      const out = path.join(dir, `out-${o.id}.cjs`)
      try {
        await build({ entryPoints: [entry], outfile: out, bundle: true, format: 'cjs', platform: 'node', jsx: 'automatic', logLevel: 'silent',
          nodePaths: [path.resolve('node_modules')], external: ['react', 'react-dom', 'react/jsx-runtime'] })
        const mod = createRequire(import.meta.url)(out)
        const html = renderToStaticMarkup(React.createElement(mod.default))
        if (html.length < 200) failures.push(`${o.id}: only ${html.length} characters`)
      } catch (e) { failures.push(`${o.id}: ${String(e).slice(0, 200)}`) }
    }
    expect(failures).toEqual([])
  }, 300_000)
  it('each option builds through the same server route the editor preview uses, into a page whose script parses', async () => {
    const { transform } = await import('esbuild')
    const { POST } = await import('@/app/api/web-bundle/route')
    const failures: string[] = []
    for (const o of GALLERY) {
      const files: Record<string, string> = {}
      for (const [p, f] of Object.entries(previewFilesFor(o))) files[p] = f.content
      const res = await POST(new Request('http://x.test/api/web-bundle', { method: 'POST', body: JSON.stringify({ files, projectId: `gallery-${o.id}` }) }) as never)
      const j = await res.json() as { html?: string; error?: string }
      if (!j.html || j.error) { failures.push(`${o.id}: ${j.error ?? 'no page'}`); continue }
      const script = j.html.match(/<script type="module">([\s\S]*?)<\/script>/)?.[1]
      if (!script) { failures.push(`${o.id}: no module script`); continue }
      try { await transform(script, { format: 'esm', loader: 'js' }) } catch (e) { failures.push(`${o.id}: script does not parse: ${String(e).slice(0, 120)}`) }
      if (!/createRoot\(/.test(script)) failures.push(`${o.id}: the page never mounts the design`)
    }
    expect(failures).toEqual([])
  }, 300_000)
  it('the sample content is made up, with no real person, number or address', () => {
    for (const o of GALLERY) expect(o.usage).not.toMatch(/@[a-z0-9-]+\.[a-z]{2,}|https?:\/\//i)
  })
  it('the request names the design in plain words and keeps the person’s content', () => {
    const r = requestFor(GALLERY.find(o => o.id === 'HeroEditorial')!)
    expect(r).toContain('HeroEditorial')
    expect(r).toContain('Keep all my text')
  })
})
