// The journeys a customer must always be able to finish, run in a real browser against the live site:
//   1 BUILD    a built project opens in the editor and its preview draws
//   2 PUBLISH  a published app loads inside its sealed frame, has the browser lock, and its form sends and says so
//   3 SIGN-IN  an app with sign-in shows it, signs in on two devices, and a saved record is there on both
//   4 PAYMENT  an app that takes money opens a real checkout in test mode
//   5 EXIT AND RETURN  records read out exactly, put back into an emptied table, and a second restore changes nothing (5b: the same, pressing the two buttons in the editor)
//
//   node scripts/journeys.mjs [https://wyberai.com]
//
// Every journey says PASS, FAIL or SKIP (and why). A SKIP is never a pass: it means that journey could not be run here
// because it needs something only the owner holds. Exit code 1 if anything FAILED; exit code 0 with skips is printed loudly.
// What it needs, all optional, all set by the owner in their own shell (never typed into chat):
//   JOURNEY_COOKIE        the Cookie header of a signed-in test account, and JOURNEY_PROJECT_ID of one of its built projects  (journey 1)
//   JOURNEY_SUBMIT_FORM=1 really send one test enquiry from the published app (it lands in the owner's connected sheet/inbox)  (journey 2)
//   JOURNEY_EMAIL, JOURNEY_PASSWORD, JOURNEY_DATA_TEXT   a test account of the sign-in app and text of a record saved once  (journey 3)
//   JOURNEY_COOKIE and JOURNEY_PROJECT_ID of a project connected to a TEST Supabase with the Connect button  (journey 5; it uses its own scratch table)
//   JOURNEY_PAY_URL, JOURNEY_PAY_BUTTON   a published app address and the text of its Pay button, with TEST keys connected  (journey 4)
//   JOURNEY_PUBLISHED, JOURNEY_SIGNIN_APP   override the two default apps below

import fs from 'node:fs'
import puppeteer from 'puppeteer-core'
import { runExitReturn } from './journey-exit-return.mjs'
import { runExitClick } from './journey-exit-click.mjs'

const BASE = (process.argv[2] || process.env.LIVE_URL || 'https://wyberai.com').replace(/\/+$/, '')
const PUBLISHED = process.env.JOURNEY_PUBLISHED || `${BASE}/app/pune-crumb-corner`
const SIGNIN_APP = process.env.JOURNEY_SIGNIN_APP || `${BASE}/app/pune-tiffin-ledger`
const wait = ms => new Promise(r => setTimeout(r, ms))
const CHROME = [process.env.CHROME_PATH, process.env.LOCAL_CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
  .find(p => p && fs.existsSync(p))
if (!CHROME) { console.log('FAIL  no Chrome found: set CHROME_PATH'); process.exit(1) }

const results = []
const record = (journey, status, note = '') => { results.push({ journey, status, note }); console.log(`${status.padEnd(4)} ${journey}${note ? '  ' + note : ''}`) }

/** The sealed frame an app runs in, once it has drawn something. */
async function appFrame(page, url) {
  // A page that will not load is a failed journey, not a crash of the whole run. One more try first: a single slow start is not an outage.
  for (let attempt = 1; ; attempt++) {
    try { await page.goto(url, { waitUntil: 'load', timeout: 45_000 }); break } catch { if (attempt >= 2) return null }
  }
  for (let i = 0; i < 80; i++) {
    const child = page.frames().find(f => f !== page.mainFrame())
    if (child) {
      const text = await child.evaluate(() => document.body?.innerText?.length ?? 0).catch(() => 0)
      if (text > 120) return child
    }
    await wait(250)
  }
  return null
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true })
try {
  // ---- 1 BUILD -------------------------------------------------------------------------------------------------------
  if (!process.env.JOURNEY_COOKIE || !process.env.JOURNEY_PROJECT_ID) {
    record('1 build', 'SKIP', 'needs JOURNEY_COOKIE and JOURNEY_PROJECT_ID (a signed-in test account). The AI build itself is covered by: npx vitest run src/lib/release-check')
  } else {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage()
    await page.setViewport({ width: 1400, height: 900 })
    const errors = []; page.on('pageerror', e => errors.push(String(e).slice(0, 160)))
    await page.setExtraHTTPHeaders({ Cookie: process.env.JOURNEY_COOKIE })
    await page.goto(`${BASE}/project/${process.env.JOURNEY_PROJECT_ID}`, { waitUntil: 'load', timeout: 60_000 })
    let built = false
    for (let i = 0; i < 90 && !built; i++) { built = /Built in/.test(await page.evaluate(() => document.body.innerText).catch(() => '')); if (!built) await wait(1000) }
    const frameDrew = page.frames().some(f => f !== page.mainFrame())
    record('1 build', built && frameDrew && !errors.length ? 'PASS' : 'FAIL', built ? (frameDrew ? errors.join(' | ') : 'the preview frame never appeared') : 'the editor never said it had built the preview')
    await ctx.close()
  }

  // ---- 2 PUBLISH -----------------------------------------------------------------------------------------------------
  {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage()
    await page.setViewport({ width: 1400, height: 900 })
    const bad = []; page.on('pageerror', e => bad.push(String(e).slice(0, 160)))
    const posts = []; page.on('response', r => { if (r.url().includes('/api/app-forms') && r.request().method() === 'POST') posts.push(r.status()) })
    const frame = await appFrame(page, PUBLISHED)
    if (!frame) record('2 publish', 'FAIL', `${PUBLISHED} never drew anything`)
    else {
      const locks = await frame.evaluate(async () => {
        try { return await Promise.race([navigator.locks.request('journey', async () => 'ok'), new Promise(r => setTimeout(() => r('timed out'), 4000))]) } catch (e) { return 'error ' + e.message }
      })
      const problems = []
      if (locks !== 'ok') problems.push('browser lock inside the frame: ' + locks)
      if (bad.length) problems.push('page errors: ' + bad.join(' | '))
      const hasForm = await frame.evaluate(() => !!document.querySelector('form input, form textarea'))
      if (process.env.JOURNEY_SUBMIT_FORM === '1' && hasForm) {
        const inputs = await frame.$$('form input:not([style*="display:none"]):not([name=company_website]), form textarea')
        const values = ['Journey Test', 'journey@example.com', 'Automatic journey check, please ignore.']
        for (let i = 0; i < Math.min(inputs.length, 3); i++) { await inputs[i].evaluate(e => e.scrollIntoView()); await inputs[i].type(values[i]) }
        await frame.$eval('form button', b => b.click())
        for (let i = 0; i < 40 && !posts.length; i++) await wait(250)
        if (posts[0] !== 200) problems.push('the form did not send (status ' + (posts[0] ?? 'none') + ')')
        else {
          await wait(1500)
          const told = await frame.evaluate(() => !!document.getElementById('wyber-sent') || /thank|sent|received|got your/i.test(document.body.innerText))
          if (!told) problems.push('the form sent but told the visitor nothing')
        }
      }
      record('2 publish', problems.length ? 'FAIL' : 'PASS', problems.join('; ') || (process.env.JOURNEY_SUBMIT_FORM === '1' ? 'drew, lock ok, form sent and said so' : 'drew, lock ok (form not sent: set JOURNEY_SUBMIT_FORM=1)'))
    }
    await ctx.close()
  }

  // ---- 3 SIGN-IN AND SAVED DATA -----------------------------------------------------------------------------------------
  {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage()
    await page.setViewport({ width: 1400, height: 900 })
    const frame = await appFrame(page, SIGNIN_APP)
    if (!frame) record('3 sign-in', 'FAIL', `${SIGNIN_APP} never drew anything`)
    else {
      const signIn = async (f) => {
        const hasPassword = await f.$('input[type=password]')
        if (!hasPassword) return 'no sign-in form'
        const email = await f.$('input[type=email], input[name*=mail i], input[autocomplete=username]')
        if (!email) return 'no email box'
        await email.type(process.env.JOURNEY_EMAIL)
        await hasPassword.type(process.env.JOURNEY_PASSWORD)
        const clicked = await f.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => /sign in|log in|login|continue/i.test(x.innerText)); if (b) { b.click(); return true } return false })
        return clicked ? '' : 'no sign-in button'
      }
      const formShown = await frame.evaluate(() => !!document.querySelector('input[type=password]'))
      if (!process.env.JOURNEY_EMAIL || !process.env.JOURNEY_PASSWORD) {
        record('3 sign-in', formShown ? 'SKIP' : 'FAIL', formShown ? 'sign-in form is there; needs JOURNEY_EMAIL, JOURNEY_PASSWORD and JOURNEY_DATA_TEXT to sign in on two devices' : 'the app shows no sign-in form')
      } else {
        const problems = []
        const second = await (await browser.createBrowserContext()).newPage()
        await second.setViewport({ width: 390, height: 800 })
        const frameB = await appFrame(second, SIGNIN_APP)
        for (const [name, f] of [['laptop', frame], ['phone', frameB]]) {
          if (!f) { problems.push(name + ': the app never drew'); continue }
          const why = await signIn(f)
          if (why) { problems.push(`${name}: ${why}`); continue }
          let inside = false
          for (let i = 0; i < 40 && !inside; i++) { await wait(500); inside = !(await f.$('input[type=password]').catch(() => null)) }
          if (!inside) { problems.push(`${name}: still on the sign-in form after 20s`); continue }
          if (process.env.JOURNEY_DATA_TEXT) {
            let seen = false
            for (let i = 0; i < 20 && !seen; i++) { seen = await f.evaluate(t => document.body.innerText.includes(t), process.env.JOURNEY_DATA_TEXT).catch(() => false); if (!seen) await wait(500) }
            if (!seen) problems.push(`${name}: the saved record "${process.env.JOURNEY_DATA_TEXT}" is not there`)
          }
        }
        record('3 sign-in', problems.length ? 'FAIL' : 'PASS', problems.join('; ') || 'signed in on laptop and phone' + (process.env.JOURNEY_DATA_TEXT ? ', saved record on both' : ' (no JOURNEY_DATA_TEXT: saved data not checked)'))
      }
    }
    await ctx.close()
  }

  // ---- 4 PAYMENT -------------------------------------------------------------------------------------------------------
  if (!process.env.JOURNEY_PAY_URL || !process.env.JOURNEY_PAY_BUTTON) {
    record('4 payment', 'SKIP', 'needs JOURNEY_PAY_URL and JOURNEY_PAY_BUTTON for an app with your TEST payment keys connected')
  } else {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage()
    await page.setViewport({ width: 1400, height: 900 })
    const frame = await appFrame(page, process.env.JOURNEY_PAY_URL)
    if (!frame) record('4 payment', 'FAIL', 'the app never drew')
    else {
      const opened = new Promise(res => { browser.once('targetcreated', t => res(t.url())); setTimeout(() => res(''), 20_000) })
      const requests = []; page.on('request', r => { if (/razorpay|dodopayments|stripe/i.test(r.url())) requests.push(r.url()) })
      const pressed = await frame.evaluate(t => { const b = [...document.querySelectorAll('button, a')].find(x => x.innerText.trim().toLowerCase().includes(t.toLowerCase())); if (b) { b.click(); return true } return false }, process.env.JOURNEY_PAY_BUTTON)
      if (!pressed) record('4 payment', 'FAIL', `no button says "${process.env.JOURNEY_PAY_BUTTON}"`)
      else {
        const url = await opened
        await wait(3000)
        const gateway = [url, ...requests].find(u => /razorpay|dodopayments|stripe/i.test(u || ''))
        record('4 payment', gateway ? 'PASS' : 'FAIL', gateway ? 'a checkout opened: ' + new URL(gateway).hostname : 'pressing Pay opened no checkout')
      }
    }
    await ctx.close()
  }

  // ---- 5 EXIT AND RETURN -----------------------------------------------------------------------------------------------
  if (!process.env.JOURNEY_COOKIE || !process.env.JOURNEY_PROJECT_ID) {
    record('5 exit and return', 'SKIP', 'needs JOURNEY_COOKIE and JOURNEY_PROJECT_ID of a project connected to a TEST Supabase with the Connect button')
  } else {
    const out = await runExitReturn({ base: BASE, cookie: process.env.JOURNEY_COOKIE, projectId: process.env.JOURNEY_PROJECT_ID })
    record('5 exit and return', out.status, out.note)
    // The same trip in the editor, pressing the two real buttons.
    const clicked = await runExitClick({ browser, base: BASE, cookie: process.env.JOURNEY_COOKIE, projectId: process.env.JOURNEY_PROJECT_ID })
    record('5b exit and return, buttons', clicked.status, clicked.note)
  }
} finally {
  await browser.close()
}

const failed = results.filter(r => r.status === 'FAIL'), skipped = results.filter(r => r.status === 'SKIP')
console.log(`\n${results.filter(r => r.status === 'PASS').length} passed, ${failed.length} failed, ${skipped.length} not run`)
if (skipped.length) console.log('NOT RUN is not a pass: ' + skipped.map(s => s.journey).join(', '))
process.exit(failed.length ? 1 : 0)
