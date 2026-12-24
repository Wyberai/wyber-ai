import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import catalog from './catalog.generated.json'
import manifest from './full-apps.generated.json'
import { downloadFiles, findApp, fullApp } from './compose'

const slugs = Object.keys(manifest)
// Starting hundreds of servers inside the whole suite slows other tests past their limits.
// A normal run starts a spread of them; FULL_APPS=all starts every one.
const step = process.env.FULL_APPS === 'all' ? 1 : Math.ceil(slugs.length / 6)
const started = slugs.filter((_, i) => i % step === 0)

// The apps keep their data in node:sqlite (Node 22.13+). CI runs an older Node, so only the file checks run there;
// the pre-push run on a current Node starts them.
const canStart = Boolean((process as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule?.('node:sqlite'))

describe('full apps in the store', () => {
  it('are all in the catalogue and have their screens', () => {
    for (const slug of slugs) {
      expect(catalog.some((a) => a.slug === slug), slug).toBe(true)
      for (const shot of fullApp(slug)!.shots) expect(existsSync(join(process.cwd(), 'public/app-previews/full', shot.file)), shot.file).toBe(true)
    }
  })

  // What a buyer gets must start on its own, away from this repository.
  it.skipIf(!canStart).each(started)('%s starts from its download', async (slug) => {
    const dir = mkdtempSync(join(tmpdir(), 'full-'))
    const files = downloadFiles(findApp(slug)!, '')
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true })
      writeFileSync(join(dir, path), content)
    }
    const child = spawn(process.execPath, [join(dir, slug, 'app.mjs')], { env: { ...process.env, PORT: '0' }, stdio: 'pipe' })
    try {
      const port = await new Promise<string>((resolve, reject) => {
        child.stdout.once('data', (d) => resolve(/localhost:(\d+)/.exec(String(d))![1]))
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
