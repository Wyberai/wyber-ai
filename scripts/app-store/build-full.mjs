// Lists the full apps in apps-full/ for the store, with pictures of their real screens with sample data (for the preview).
//   node scripts/app-store/build-full.mjs
import { readFileSync, writeFileSync, readdirSync, mkdirSync, mkdtempSync, rmSync, existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const source = join(root, 'apps-full')
const out = join(root, 'public/app-previews/full')
const puppeteer = createRequire(join(root, 'package.json'))('puppeteer-core')

// Each app folder has a store.mjs: { demo?(api), screens: [[label, path or menu button, text that must appear]] }.
// Pass slugs to rebuild just those; with none, every app is rebuilt.

const read = (path) => readFileSync(path, 'utf8')
const walk = (dir, base = '') => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name), base + e.name + '/') : [base + e.name]))
// The download carries what is needed to run; tests need a browser from this repo.
const ships = (p) => !p.startsWith('data/') && !/(^|\/)(testing|test|ui-test|store)\.mjs$/.test(p)
const section = (readme, title) => (readme.split(`## ${title}`)[1] ?? '').split('\n## ')[0].trim()

mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({ executablePath: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync), headless: true })
const target = join(root, 'src/lib/app-store/full-apps.generated.json')
const manifest = existsSync(target) ? JSON.parse(read(target)) : {}
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(source).filter((d) => existsSync(join(source, d, 'store.mjs')))
try {
  for (const slug of wanted) {
    const dir = join(source, slug)
    const plan = (await import(pathToFileURL(join(dir, 'store.mjs')))).default
    const dataDir = mkdtempSync(join(tmpdir(), 'shots-'))
    const { build } = await import(pathToFileURL(join(dir, 'app.mjs')))
    const app = build({ dataDir, port: 0 })
    const base = `http://127.0.0.1:${await app.listen()}`
    let cookie = ''
    const api = async (path, method = 'GET', body) => {
      const res = await fetch(base + '/api' + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) }, body: body && JSON.stringify(body) })
      cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(`${slug} ${method} ${path}: ${json?.error}`)
      return json
    }
    await api('/setup', 'POST', { name: 'Alex Morgan', email: 'alex@example.test', password: 'preview-only-pass' })
    await plan.demo?.(api)
    const context = await browser.createBrowserContext()
    const page = await context.newPage()
    await page.setViewport({ width: 1280, height: 800 })
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
    const [name, value] = cookie.split('=')
    await page.setCookie({ name, value, url: base })
    const shots = []
    for (const [i, [label, where, expect]] of plan.screens.entries()) {
      if (where.startsWith('/')) await page.goto(base + where, { waitUntil: 'networkidle0' })
      else await page.evaluate((t) => [...document.querySelectorAll('nav button, header button')].find((b) => b.textContent.trim() === t).click(), where)
      if (expect) await page.waitForFunction((t) => document.body.innerText.toLowerCase().includes(t.toLowerCase()), { timeout: 8000 }, expect)
      await new Promise((r) => setTimeout(r, 900))
      const file = `${slug}-${i + 1}.jpg`
      await page.screenshot({ path: join(out, file), type: 'jpeg', quality: 72 })
      shots.push({ file, label })
    }
    await context.close()
    app.server.closeAllConnections()
    await app.close()
    // Windows can hold the folder a moment longer; a leftover temp folder is not a failure.
    try { rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) } catch {}

    const readme = read(join(dir, 'README.md'))
    manifest[slug] = {
      shots,
      port: Number(/localhost:(\d+)/.exec(readme)[1]),
      features: section(readme, 'What it does').split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2).replaceAll('`', '')),
      missing: section(readme, 'Not included').split('\n')[0].replace(/ Put it behind HTTPS.*$/, ''),
    }
    console.log(slug, shots.length, 'screens')
    writeFileSync(target, JSON.stringify(manifest, null, 1))
  }
} finally {
  await browser.close()
}
