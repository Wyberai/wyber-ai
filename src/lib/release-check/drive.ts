// Uses a built app the way its owner would, in a real browser, and says what could not be done. Test code only.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { NextRequest } from 'next/server'
import type { Browser, Page } from 'puppeteer-core'
import { POST } from '@/app/api/web-bundle/route'
import { sanitizeFiles } from '../sanitize-files'
import type { AppEntity, AppModel } from '../app-spec/types'
import type { Brief } from './briefs'

export const CHROME = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
  .find(p => p && fs.existsSync(p))

const OUT = path.join(os.tmpdir(), 'wyber-release-check')
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

async function open(browser: Browser, id: string, files: Record<string, string>): Promise<{ page: Page; errors: string[]; url: string }> {
  const res = await POST(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files: sanitizeFiles(files), projectId: id }) }))
  const built = await res.json() as { html?: string; error?: string }
  if (!built.html || built.error) throw new Error(`does not build: ${built.error}`)
  fs.mkdirSync(OUT, { recursive: true })
  const file = path.join(OUT, `${id}.html`)
  fs.writeFileSync(file, built.html)
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  await page.setViewport({ width: 1280, height: 900 })
  const errors: string[] = []
  page.on('pageerror', e => errors.push(String(e).slice(0, 200)))
  const url = 'file:///' + file.replace(/\\/g, '/')
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 60_000 })
  return { page, errors, url }
}

/** Presses the last button or link with exactly this name (a dialog is last in the page). */
async function press(page: Page, name: string): Promise<boolean> {
  const done = await page.evaluate(wanted => {
    const all = [...document.querySelectorAll<HTMLElement>('button, a')].reverse()
    const hit = all.find(el => (el.textContent ?? '').trim().toLowerCase() === wanted || (el.getAttribute('aria-label') ?? '').trim().toLowerCase() === wanted)
    hit?.click()
    return Boolean(hit)
  }, name.toLowerCase())
  await wait(250)
  return done
}

const bodyText = (page: Page) => page.evaluate(() => document.body.innerText)

/** Lists that others point at come first, so there is someone to pick. */
function inOrder(entities: AppEntity[]): AppEntity[] {
  const done = new Set<string>()
  const out: AppEntity[] = []
  while (out.length < entities.length) {
    const next = entities.find(e => !done.has(e.id) && e.fields.every(f => f.type !== 'ref' || done.has(f.ref!) || f.ref === e.id))
      ?? entities.find(e => !done.has(e.id))!
    done.add(next.id)
    out.push(next)
  }
  return out
}

async function addRecord(page: Page, entity: AppEntity, model: AppModel): Promise<string | null> {
  if (!(await press(page, entity.label))) return `no way to open "${entity.label}"`
  if (!(await press(page, `add ${entity.singular}`))) return `no "Add ${entity.singular}" button`
  const run = model.billRun
  const today = await page.evaluate(() => new Date().toLocaleDateString('en-CA'))
  for (const f of entity.fields) {
    const box = `#f-${entity.id}-${f.id}`
    if (!(await page.$(box))) continue
    if (f.type === 'ref') {
      const first = await page.$eval(box, el => (el as HTMLSelectElement).options[1]?.value ?? '')
      if (first) await page.select(box, first)
    } else if (f.type === 'select' || f.type === 'checkbox' || f.type === 'longtext') {
      continue
    } else {
      const value = f.type === 'date' ? today
        : f.type === 'phone' ? '9000000001'
        : run && f.id === run.rate && entity.id === run.party ? '80'
        : run && f.id === run.quantity && entity.id === run.source ? '3'
        : f.type === 'number' || f.type === 'money' ? '100'
        : `Check ${entity.singular}`
      await page.$eval(box, (el, v) => {
        const input = el as HTMLInputElement
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }, value)
    }
  }
  await page.evaluate(() => (document.querySelector<HTMLElement>('form button[type="submit"]'))?.click())
  await wait(300)
  const stuck = await page.evaluate(() => [...document.querySelectorAll('[role="alert"]')].map(e => e.textContent).join(' '))
  if (stuck) return `could not add a ${entity.singular}: ${stuck.slice(0, 160)}`
  return null
}

export async function driveApp(browser: Browser, brief: Brief, model: AppModel, files: Record<string, string>, enter?: string): Promise<string[]> {
  const failures: string[] = []
  const names = model.entities.map(e => `${e.label} ${e.singular}`).join(' | ')
  for (const wanted of brief.keeps ?? []) if (!wanted.test(names)) failures.push(`keeps nothing matching ${wanted} (has: ${names})`)
  if (brief.bills && !model.billRun) failures.push('cannot work out the bills: the owner would have to type each one')

  const { page, errors } = await open(browser, brief.id, files)
  try {
    // A SaaS opens on its sales page; the product is behind this button.
    if (enter && !(await press(page, enter))) failures.push(`no "${enter}" button on the first page`)
    // The demo account lives only in this throwaway browser.
    if (enter && (await page.$('input[type="password"]'))) {
      for (const box of await page.$$('form input')) {
        const kind = await box.evaluate(el => (el as HTMLInputElement).type)
        if (kind === 'checkbox') await box.evaluate(el => (el as HTMLElement).click())
        else await box.type(kind === 'email' ? 'owner@example.com' : kind === 'password' ? 'release-check-1234' : 'Check Gym')
      }
      await page.evaluate(() => document.querySelector<HTMLElement>('form button[type="submit"]')?.click())
      await wait(600)
    }
    await press(page, 'skip for now')
    const added: AppEntity[] = []
    for (const entity of inOrder(model.entities)) {
      // With a bill run the bills must come from the run, not from typing.
      if (model.billRun?.bills === entity.id) continue
      const problem = await addRecord(page, entity, model)
      if (problem) failures.push(problem)
      else added.push(entity)
    }
    // A SaaS also needs a screen for whoever owns it, kept out of the customers' menu.
    if (enter) {
      const menu = await page.evaluate(() => [...document.querySelectorAll('aside button, aside a')].map(e => (e.textContent ?? '').trim()))
      if (menu.includes('Overview')) failures.push("the owner's overview is in the customer's menu")
      if (!(await press(page, 'owner console'))) failures.push('no way to the owner console')
      const seen = await bodyText(page)
      if (!/made-up customers/.test(seen) || !/Demo customer A/.test(seen)) failures.push('the owner console does not show its marked sample customers')
      if (!(await press(page, 'pause')) || !/Resume/.test(await bodyText(page))) failures.push('cannot pause a customer in the owner console')
    }
    const run = model.billRun
    if (run) {
      // The daily round: one tap on the home screen marks one more for that person.
      const party = model.entities.find(e => e.id === run.party)!
      await press(page, 'home')
      if (!(await press(page, `one more for check ${party.singular}`))) failures.push('no one-tap way to mark what a person took today')
      const bills = model.entities.find(e => e.id === run.bills)!
      await press(page, bills.label)
      if (!(await press(page, 'make the bills'))) failures.push('no "Make the bills" button')
      const text = await bodyText(page)
      const total = run.quantity ? '320' : '160'
      if (!/1 bill made/.test(text)) failures.push('pressing "Make the bills" made no bill')
      else if (!text.includes(`₹${total}`)) failures.push(`the bill is not ₹${total}`)
      else added.push(bills)
    }
    await page.reload({ waitUntil: 'networkidle0' })
    await wait(300)
    for (const entity of added) {
      await press(page, entity.label)
      const text = await bodyText(page)
      if (/No .+ yet/.test(text)) failures.push(`"${entity.label}" is empty after a reload`)
      if (/\bundefined\b|\bNaN\b|\[object /.test(text)) failures.push(`broken text on the "${entity.label}" screen`)
    }
    for (const e of errors) failures.push(`error on screen: ${e}`)
    if (failures.length) await page.screenshot({ path: path.join(OUT, `${brief.id}.png`) as `${string}.png` })
  } finally {
    await page.browserContext().close()
  }
  return failures
}

export async function driveSite(browser: Browser, brief: Brief, files: Record<string, string>): Promise<string[]> {
  const failures: string[] = []
  const { page, errors } = await open(browser, brief.id, files)
  try {
    const found = await page.evaluate(() => ({
      text: document.body.innerText,
      headings: document.querySelectorAll('h1').length,
      forms: document.querySelectorAll('form').length,
      dead: [...document.querySelectorAll('a[href^="#"]')].map(a => a.getAttribute('href')!).filter(h => h.length > 1 && !document.getElementById(h.slice(1))),
    }))
    if (found.headings !== 1) failures.push(`has ${found.headings} main headings`)
    if (!found.forms) failures.push('no enquiry form, so a visitor cannot get in touch')
    if (found.dead.length) failures.push(`links that go nowhere: ${[...new Set(found.dead)].join(', ')}`)
    if (/\bundefined\b|\bNaN\b|lorem ipsum|placeholder image/i.test(found.text)) failures.push('broken or placeholder text on the page')
    if (/\$\s?\d/.test(found.text)) failures.push('prices in dollars for an Indian business')
    for (const e of errors) failures.push(`error on screen: ${e}`)
    if (failures.length) await page.screenshot({ path: path.join(OUT, `${brief.id}.png`) as `${string}.png` })
  } finally {
    await page.browserContext().close()
  }
  return failures
}
