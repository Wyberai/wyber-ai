// Does the main job of each preview work from start to finish?
//   node scripts/app-store/test-flows.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const puppeteer = createRequire(join(root, 'package.json'))('puppeteer-core')
const out = join(root, 'public/app-previews')
const all = JSON.parse(readFileSync(join(root, 'src/lib/app-store/catalog.generated.json'), 'utf8'))
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)
const browser = await puppeteer.launch({ executablePath: chrome, headless: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// Clicks through the page's own handlers, so animations in flight do not matter.
const click = (page, text, scope = 'button') => page.evaluate((text, scope) => { const b = [...document.querySelectorAll(scope)].find((e) => (e.getAttribute('aria-label') || e.textContent).trim().startsWith(text)); if (!b) throw new Error('no button: ' + text); b.click() }, text, scope)
const has = async (page, text) => { for (let i = 0; i < 20; i++) { if (await page.evaluate((t) => document.body.innerText.toLowerCase().includes(t.toLowerCase()), text)) return; await wait(150) } throw new Error('never showed: ' + text) }
const fill = async (page, selector, value) => { await page.waitForSelector(selector); await page.type(selector, value) }

async function flow(page, app) {
  if (app.kind === 'saas' || app.kind === 'mobile') {
    await click(page, app.kind === 'saas' ? 'New ' + app.noun.toLowerCase() : 'Add ' + app.noun)
    await fill(page, '.drawer[aria-label^="New"] input[required]', 'Zebra test entry')
    await click(page, 'Save', '.drawer[aria-label^="New"] button')
    await has(page, app.noun + ' added')
    await page.reload({ waitUntil: 'load' })
    await wait(500)
    const kept = await page.evaluate((k) => (localStorage.getItem(k) || '').includes('Zebra test entry'), 'wy:' + app.slug)
    if (!kept) throw new Error('new record was not kept')
  } else if (app.kind === 'webapp') {
    await page.evaluate(() => { const b = [...document.querySelectorAll('main button.primary')].find((e) => e.textContent.trim() !== 'All'); if (!b) throw new Error('nothing to add'); b.click() })
    await click(page, 'Basket')
    await fill(page, '.drawer input[placeholder="Your name"]', 'Pat')
    await fill(page, '.drawer input[placeholder="Email or phone"]', 'pat@example.test')
    await click(page, 'Place order', '.drawer button')
    await has(page, 'Your orders')
    await click(page, 'Staff')
    await click(page, 'Move to In progress')
    await has(page, 'Move to Ready')
    await click(page, 'Add ' + app.noun.toLowerCase())
    await fill(page, '.drawer[aria-label^="New"] input[required]', 'Zebra test item')
    await click(page, 'Save', '.drawer[aria-label^="New"] button')
    await has(page, 'Zebra test item')
  } else {
    await fill(page, 'input[name="name"]', 'Pat')
    await fill(page, 'input[name="contact"]', 'pat@example.test')
    await click(page, 'Send request')
    await has(page, 'Thank you, Pat')
  }
}

const failed = {}
const only = process.argv[2] === 'failed' ? Object.keys(JSON.parse(readFileSync(join(out, 'flow-results.json'), 'utf8'))) : null
const queue = all.filter((a) => !only || only.includes(a.slug))
const total = queue.length
await Promise.all(Array.from({ length: 4 }, async () => {
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  await page.setViewport({ width: 1280, height: 900 })
  while (queue.length) {
    const app = queue.shift()
    try {
      await page.goto(pathToFileURL(join(out, app.slug + '.html')).href, { waitUntil: 'load' })
      await page.evaluate(() => localStorage.clear())
      await page.reload({ waitUntil: 'load' })
      await wait(500)
      await flow(page, app)
    } catch (e) { failed[app.slug] = e.message.slice(0, 160) }
  }
  await context.close()
}))
await browser.close()
writeFileSync(join(out, 'flow-results.json'), JSON.stringify(failed))
console.log(`main task: ${total - Object.keys(failed).length} passed, ${Object.keys(failed).length} failed`)
for (const [s, m] of Object.entries(failed).slice(0, 25)) console.log(s, '|', m)
