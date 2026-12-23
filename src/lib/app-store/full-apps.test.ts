import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import catalog from './catalog.generated.json'
import manifest from './full-apps.generated.json'
import { downloadFiles, findApp, fullApp } from './compose'

const slugs = Object.keys(manifest)

describe('full apps in the store', () => {
  it('are all in the catalogue and have their screens', () => {
    for (const slug of slugs) {
      expect(catalog.some((a) => a.slug === slug), slug).toBe(true)
      for (const shot of fullApp(slug)!.shots) expect(existsSync(join(process.cwd(), 'public/app-previews/full', shot.file)), shot.file).toBe(true)
    }
  })

  it('match the source in apps-full (rebuild with scripts/app-store/build-full.mjs)', () => {
    const tidy = (s: string) => s.replace(/\r\n/g, '\n')
    for (const slug of slugs) for (const [path, content] of Object.entries(fullApp(slug)!.files)) expect(tidy(content), path).toBe(tidy(readFileSync(join(process.cwd(), 'apps-full', path), 'utf8')))
  })

  // What a buyer gets must start on its own, away from this repository.
  it.each(slugs)('%s starts from its download', async (slug) => {
    const dir = mkdtempSync(join(tmpdir(), 'full-'))
    const files = downloadFiles(findApp(slug)!, '')
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true })
      writeFileSync(join(dir, path), content)
    }
    const port = 4700 + slugs.indexOf(slug)
    const child = spawn(process.execPath, [join(dir, slug, 'app.mjs')], { env: { ...process.env, PORT: String(port) }, stdio: 'pipe' })
    try {
      await new Promise<void>((resolve, reject) => {
        child.stdout.once('data', () => resolve())
        child.once('exit', (code) => reject(new Error(`exited ${code}`)))
      })
      for (const url of ['/', '/app.js', '/base.css']) {
        const res = await fetch(`http://127.0.0.1:${port}${url}`)
        // Dealtide draws its own styles, so it has no shared stylesheet to serve.
        if (url !== '/base.css' || files[`${slug}/public/index.html`].includes('base.css')) expect(res.status, url).toBe(200)
      }
    } finally {
      const gone = new Promise((r) => child.once('exit', r))
      child.kill()
      await gone
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
    }
  }, 30_000)
})
