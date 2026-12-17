// Journey 5b, EXIT AND RETURN IN THE BROWSER: the two buttons a person actually presses.
//   Take my business with me   downloads one ZIP holding the app and the records
//   Bring my data back         picks that same ZIP and puts the records into an emptied table
// It uses the scratch table of journey 5 (wyber_journey_roundtrip) in the test account's connected Supabase.
// `browser` is a puppeteer browser; `fetchImpl` is for the setup calls only (a test can pass a stand-in).

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { scratchApi, TABLE, SEED, same } from './journey-exit-return.mjs'

const wait = ms => new Promise(r => setTimeout(r, ms))
const buttonByText = (page, text) => page.evaluateHandle(t => [...document.querySelectorAll('button')].find(b => b.innerText.trim() === t) || null, text).then(h => h.asElement())

export async function runExitClick({ browser, base, cookie, projectId, fetchImpl = fetch, seconds = 60 }) {
  const api = scratchApi({ base, cookie, projectId, fetchImpl })
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'wyber-journey-'))
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const problems = [], said = []
  const errors = []; page.on('pageerror', e => errors.push(String(e).slice(0, 140)))
  try {
    await api.setup(); await api.emptyIt(); await api.seed()
    // Downloads are allowed for this journey's own browser context only, into its own folder.
    const root = await browser.target().createCDPSession()
    await root.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: folder, browserContextId: ctx.id })
    await page.setViewport({ width: 1400, height: 900 })
    await page.setExtraHTTPHeaders({ Cookie: cookie })
    await page.goto(`${base}/project/${projectId}`, { waitUntil: 'load', timeout: 60_000 })

    // The Supabase window opens on this event; it is asked again until the button shows, because the editor takes a moment to listen.
    let take = null
    for (let i = 0; i < seconds && !take; i++) {
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('wyber-open-supabase'))).catch(() => {})
      await wait(1000)
      take = await buttonByText(page, 'Take my business with me')
    }
    if (!take) return { status: 'SKIP', note: 'the Take my business with me button never appeared: the project is not connected with the Connect button, or the editor did not open' }

    // OUT
    await take.click()
    let zip = null
    for (let i = 0; i < seconds * 2 && !zip; i++) {
      await wait(500)
      zip = fs.readdirSync(folder).find(f => f.endsWith('.zip')) || null
    }
    if (!zip) problems.push('out: pressing the button downloaded no ZIP. The window says: ' + (await page.evaluate(() => [...document.querySelectorAll('[role=status],[role=alert]')].map(e => e.textContent).join(' / ')).catch(() => '')).slice(0, 160))
    const file = zip && path.join(folder, zip)
    if (file) {
      const bytes = fs.readFileSync(file)
      if (bytes.subarray(0, 2).toString() !== 'PK') problems.push('out: the download is not a ZIP')
      else if (!bytes.includes(Buffer.from('WYBER_BUSINESS.json'))) problems.push('out: the ZIP has no WYBER_BUSINESS.json')
      else if (!bytes.includes(Buffer.from(`wyber-data/${TABLE}.json`))) problems.push('out: the ZIP has no records for the scratch table')
      else said.push('button downloaded a ZIP with the app and the records')
    }
    const told = await page.evaluate(() => document.body.innerText).catch(() => '')
    if (zip && !/Saved: your app and \d+ record/.test(told)) problems.push('out: the window did not say it had saved')

    // BACK
    if (file && !problems.length) {
      await api.emptyIt()
      const input = await page.$('input[type=file][accept*=zip]')
      if (!input) problems.push('back: no file picker for Bring my data back')
      else {
        await input.uploadFile(file)
        let line = ''
        for (let i = 0; i < seconds * 2 && !new RegExp(`${TABLE}[^\n]*3 of 3`).test(line); i++) {
          await wait(500)
          line = await page.evaluate(() => document.body.innerText).catch(() => '')
        }
        if (!new RegExp(`${TABLE}[^\n]*3 of 3`).test(line)) problems.push('back: the window did not report the three records added')
        else said.push('Bring my data back added the records')
        const after = await api.readTable()
        if (!after.rows || !same(after.rows, SEED)) problems.push('back: the records in the database are not the ones that were saved')
        else said.push('they match')
      }
    }
    if (errors.length) problems.push('page errors: ' + errors.join(' | '))
  } catch (e) {
    problems.push(String(e.message || e).slice(0, 200))
  } finally {
    try { await api.emptyIt() } catch { /* the next run empties it first */ }
    await ctx.close().catch(() => {})
    fs.rmSync(folder, { recursive: true, force: true })
  }
  return problems.length ? { status: 'FAIL', note: problems.join('; ') } : { status: 'PASS', note: said.join(', ') }
}
