// node apps-full/slotwise/ui-test.mjs [screenshot folder] — clicks through the real screens.
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { build } from './app.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const puppeteer = createRequire(join(here, '..', '..', 'package.json'))('puppeteer-core')
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)
const shots = process.argv[2]
const dataDir = mkdtempSync(join(tmpdir(), 'slotwise-ui-'))
const app = build({ dataDir, port: 0 })
const base = `http://127.0.0.1:${await app.listen()}`
const browser = await puppeteer.launch({ executablePath: chrome, headless: true })
const page = await browser.newPage()
const problems = []
page.on('pageerror', (e) => problems.push(e.message))
page.on('console', (m) => m.type() === 'error' && !m.text().includes('Failed to load resource') && problems.push(m.text()))
page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`))
await page.setViewport({ width: 1280, height: 860 })

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const click = async (text, scope = 'button') => {
  await page.waitForFunction((t, s) => [...document.querySelectorAll(s)].some((e) => e.textContent.trim().startsWith(t)), { timeout: 8000 }, text, scope)
  await page.evaluate((t, s) => [...document.querySelectorAll(s)].find((e) => e.textContent.trim().startsWith(t)).click(), text, scope)
  await wait(450)
}
const has = (text) => page.waitForFunction((t) => document.body.innerText.includes(t), { timeout: 8000 }, text)
const type = async (name, value) => { await page.waitForSelector(`[name=${name}]`); await page.type(`[name=${name}]`, value) }
const shot = async (name) => shots && page.screenshot({ path: join(shots, `slotwise-${name}.jpg`), type: 'jpeg', quality: 70 })
const step = async (name, fn) => { try { await fn() } catch (e) { problems.push(`${name}: ${e.message}`); await shot('failed-' + name.replaceAll(' ', '-')); throw e } }

try {
  await step('client books', async () => {
    await page.goto(base, { waitUntil: 'networkidle0' })
    await shot('1-services')
    await click('Cut and finish', 'button.choice')
    await click('Anyone free', 'button.choice')
    // Tomorrow onwards, skipping days with nothing free.
    for (let i = 1; i < 8; i++) {
      await page.evaluate((n) => document.querySelectorAll('.days button')[n].click(), i)
      await wait(400)
      if (await page.$('.times button')) break
    }
    await shot('2-times')
    await page.click('.times button')
    await wait(400)
    await type('name', 'Pat Lee'); await type('email', 'pat@example.test')
    await click('Book it')
    await has('You are booked')
    await shot('3-booked')
  })
  await step('client manages', async () => {
    await click('Manage my booking', 'a')
    await has('Choose a new time')
  })
  await step('owner sets up', async () => {
    await page.goto(base + '/?desk', { waitUntil: 'networkidle0' })
    await type('name', 'Owner'); await type('email', 'owner@example.test'); await type('password', 'test-password-1')
    await click('Create account')
    await has('New booking')
  })
  await step('desk books and completes', async () => {
    const date = await page.evaluate(() => { const d = new Date(); do d.setDate(d.getDate() + 1); while (d.getDay() === 0); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })
    await click('New booking')
    await type('name', 'Sam Field'); await type('email', 'sam@example.test')
    await page.$eval('dialog [name=date]', (el, v) => { el.value = v }, date)
    await page.$eval('dialog [name=time]', (el) => { el.value = '15:00' })
    await page.select('dialog [name=staffId]', 'priya')
    await click('Save booking')
    await has('Sam Field')
    await shot('4-calendar')
    await click('15:00 Sam Field', 'button.visit')
    await click('Arrived', 'dialog button')
    await click('15:00 Sam Field', 'button.visit')
    await click('Complete', 'dialog button')
  })
  for (const [name, expect] of [['Clients', 'sam@example.test'], ['Services', 'Repair treatment'], ['Team', 'Maya Okafor'], ['Reports', 'Earned by service'], ['Messages', 'Booked:'], ['Settings', 'Webhooks']]) {
    await step('screen ' + name, async () => { await click(name, 'nav button'); await has(expect); await wait(500); await shot('5-' + name.toLowerCase()) })
  }
  await step('phone width', async () => {
    await page.setViewport({ width: 390, height: 800, isMobile: true, hasTouch: true })
    for (const url of ['/?desk', '/']) {
      await page.goto(base + url, { waitUntil: 'networkidle0' })
      await wait(600)
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      if (wide > 2) throw new Error(`${url} scrolls sideways by ${wide}px`)
    }
    await shot('6-phone')
  })
} catch {} finally {
  await browser.close()
  app.server.closeAllConnections()
  await app.close()
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
}
console.log(problems.length ? `screens: ${problems.length} problems\n${problems.join('\n')}` : 'screens: all steps passed, no errors')
if (problems.length) process.exitCode = 1
