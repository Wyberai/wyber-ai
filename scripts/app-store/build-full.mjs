// Packs the full apps in apps-full/ for the store: their files (for the download)
// and pictures of their real screens with sample data (for the preview).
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

const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)

// Per app: sample activity added through its own API, then the screens to show.
// A screen is [label, path or menu button, text that must appear].
const APPS = {
  slotwise: {
    async demo(api) {
      const people = ['Priya Shah', 'Tom Alder', 'Ines Moreau', 'Kofi Mensah', 'Lena Fischer', 'Marco Ruiz']
      const desk = await api('/settings')
      const date = new Date(); while (date.getDay() === 0) date.setDate(date.getDate() + 1)
      const today = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
      let n = 0
      for (const start of [600, 690, 780, 870, 960]) for (const staffId of ['maya', 'jon', 'ana', 'sam']) {
        if ((start / 90 + staffId.length) % 2 < 1 || n >= 9) continue
        const name = people[n % people.length]
        const ok = await api('/bookings', 'POST', { serviceId: desk?.services?.[0]?.id ?? 'cut', staffId, date: today, start, name, email: name.toLowerCase().replace(' ', '.') + '@example.test' }).then(() => true, () => false)
        if (ok) n++
      }
    },
    screens: [['Online booking', '/', 'Cut'], ['Day diary', '/?desk', 'New booking']],
  },
  dealtide: { screens: [['Pipeline', '/', 'Pipeline'], ['Forecast', 'Forecast', 'Forecast'], ['Enquiry form', '/?enquire', '']] },
  billcrate: {
    async demo(api) {
      const make = async (clientId, description, quantity, price, days) => (await api('/invoices', 'POST', { clientId, due: day(days), discount: 0, lines: [{ description, quantity, price, taxRate: 10 }] })).id
      for (const [client, what, qty, price, days, paid] of [['c1', 'Fitted shelving', 3, 42000, 14, true], ['c2', 'Oak counter', 1, 185000, 14, false], ['c1', 'Door repairs', 4, 9500, 7, false], ['c2', 'Window seat', 1, 64000, 21, true]]) {
        const id = await make(client, what, qty, price, days)
        const sent = await api(`/invoices/${id}/send`, 'POST', {})
        if (paid) await api(`/invoices/${id}/payments`, 'POST', { amount: sent?.total ?? Math.round(qty * price * 1.1), method: 'Bank transfer' })
      }
      for (const [supplier, category, amount] of [['Timber Yard', 'Materials', 38000], ['Fuel stop', 'Travel', 6400], ['Tool hire', 'Equipment', 12500]]) await api('/expenses', 'POST', { supplier, category, amount })
    },
    screens: [['Invoices', '/', 'INV-'], ['Reports', 'Reports', 'Owed to you'], ['Clients', 'Clients', 'Harper']],
  },
  sprintloom: {
    async demo(api) {
      const { id } = await api('/sprints', 'POST', { projectId: 'p1', name: 'Sprint 1', goal: 'Smoother checkout', finish: day(12) })
      for (const i of [0, 1, 2, 3, 4]) await api('/issues/i' + i, 'PATCH', { sprintId: id })
      await api(`/sprints/${id}/start`, 'POST', {})
      for (const [i, status] of [[0, 'done'], [1, 'doing'], [2, 'review']]) await api('/issues/i' + i, 'PATCH', { status })
    },
    screens: [['Board', '/', 'In progress'], ['Backlog', 'Backlog', 'WEB-'], ['Reports', 'Reports', 'Burndown']],
  },
  deskwise: {
    async demo(api) {
      for (const [name, subject, priority, topic, message] of [['Priya Shah', 'Cannot sign in on my phone', 'high', 'Accounts', 'The button does nothing when I tap it.'], ['Tom Alder', 'Invoice shows the old address', 'normal', 'Billing', 'We moved last month.'], ['Ines Moreau', 'Export is missing a column', 'low', 'Reports', 'The date column is not there.'], ['Kofi Mensah', 'Site is down for our team', 'urgent', 'Outage', 'Nobody can open it.']]) {
        const { number } = await api('/tickets', 'POST', { name, subject, priority, topic, message, email: name.toLowerCase().replace(' ', '.') + '@example.test' })
        if (priority === 'normal') await api(`/tickets/${number}/reply`, 'POST', { body: 'Thanks Tom. I have updated the address on your account.' })
      }
    },
    screens: [['Tickets', '/', 'Cannot sign in'], ['Reports', 'Reports', 'Hours to first reply'], ['Customer help page', '/?help', 'How can we help']],
  },
  stockpilot: { screens: [['Stock', '/', 'BOX-S'], ['Reports', 'Reports', 'Stock at cost'], ['Suppliers', 'Suppliers', 'Halden']] },
  hirestream: { screens: [['Pipeline', '/', 'Amara'], ['Reports', 'Reports', 'Candidates'], ['Careers page', '/?careers', 'Product designer']] },
}

const read = (path) => readFileSync(path, 'utf8')
const walk = (dir, base = '') => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name), base + e.name + '/') : [base + e.name]))
// The download carries what is needed to run; tests need a browser from this repo.
const ships = (p) => !p.startsWith('data/') && !/(^|\/)(testing|test|ui-test)\.mjs$/.test(p)
const section = (readme, title) => (readme.split(`## ${title}`)[1] ?? '').split('\n## ')[0].trim()

mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({ executablePath: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync), headless: true })
const manifest = {}
try {
  const kit = Object.fromEntries(walk(join(source, '_kit')).filter(ships).map((p) => ['_kit/' + p, read(join(source, '_kit', p))]))
  for (const [slug, plan] of Object.entries(APPS)) {
    const dir = join(source, slug)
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
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })

    const readme = read(join(dir, 'README.md'))
    const files = { ...kit }
    for (const p of walk(dir).filter(ships)) files[`${slug}/${p}`] = read(join(dir, p))
    manifest[slug] = {
      shots,
      port: Number(/localhost:(\d+)/.exec(readme)[1]),
      features: section(readme, 'What it does').split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2).replaceAll('`', '')),
      missing: section(readme, 'Not included').split('\n')[0].replace(/ Put it behind HTTPS.*$/, ''),
      files,
    }
    console.log(slug, shots.length, 'screens,', Object.keys(files).length, 'files')
  }
} finally {
  await browser.close()
}
writeFileSync(join(root, 'src/lib/app-store/full-apps.generated.json'), JSON.stringify(manifest))
