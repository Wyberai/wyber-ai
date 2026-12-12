// Sign-in connections for published apps: what a visitor can cause, what they cannot, and the real script in real Chrome.
import http from 'node:http'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import puppeteer from 'puppeteer-core'
import { makeFakeDb, type Tables } from '@/lib/agency/fake-db'
import { CHROME } from '@/lib/release-check/drive'
import { cleanEntry } from './entry'
import { destination, readChoices, DESTINATIONS, type Choices, type Job } from './destinations'
import { handleFormEntry, type Ctx } from './handler'
import { formsSnippet, injectFormSender } from './snippet'

const PID = '11111111-1111-4111-8111-111111111111'
const owner = { email: 'owner@shop.test', app: 'Sweet Crumb' }
const entry = cleanEntry({ Name: 'Asha Rao', Email: 'asha@example.com', Phone: '+91 98450 12345', Message: '=HYPERLINK("x") <!channel> two kilos' })!

describe('what a visitor typed', () => {
  it('keeps the enquiry and drops secrets and card numbers', () => {
    const e = cleanEntry({ name: 'Asha', password: 'hunter2', card: '4111111111111111', note: '4111 1111 1111 1111', otp: '123456', message: 'Hello' })!
    expect(e.fields).toEqual({ name: 'Asha', message: 'Hello' })
  })
  it('ignores a search box', () => {
    expect(cleanEntry({ q: 'bread' })).toBeNull()
    expect(cleanEntry('nonsense')).toBeNull()
  })
})

describe('where it goes', () => {
  it('stores text as text in a sheet and cannot ping a Slack channel', () => {
    const sheet = destination('googlesheets')!.job(entry, { sheetId: 'x'.repeat(30) }, owner)!
    expect(sheet.arguments.valueInputOption).toBe('RAW')
    const slack = destination('slack')!.job(entry, { channel: 'orders' }, owner)!
    expect(String(slack.arguments.text)).not.toContain('<!channel>')
  })
  it('emails only the owner, whatever the visitor typed', () => {
    expect(destination('gmail')!.job(entry, {}, owner)!.arguments.recipient_email).toBe('owner@shop.test')
  })
  it('will not switch on without the setting it needs, and reads saved settings as untrusted', () => {
    expect(readChoices({ destinations: { googlesheets: { on: true }, slack: { on: true, channel: 'bad channel!' }, evil: { on: true } } })).toEqual({ googlesheets: { on: false }, slack: { on: false } })
    expect(readChoices({ destinations: { googlesheets: { on: true, sheetId: `https://docs.google.com/spreadsheets/d/${'a'.repeat(30)}/edit` } } }).googlesheets).toEqual({ on: true, sheetId: 'a'.repeat(30) })
  })
})

describe('the public address', () => {
  let ran: Job[], told: string[], used: Map<string, number>, published: boolean, choices: Choices, failWith: string
  const ctx = (): Ctx => ({
    ip: '9.9.9.9',
    store: {
      project: async id => (id === PID ? { id, user_id: 'OWNER', name: 'Sweet Crumb', is_public: published, published_url: published ? 'https://x.test' : null } : null),
      choices: async () => choices,
      ownerEmail: async () => owner.email,
    },
    allow: async (key, max) => { const n = (used.get(key) ?? 0) + 1; used.set(key, n); return n <= max },
    run: async (_o, job) => { if (failWith) throw new Error(failWith); ran.push(job) },
    broken: async (_o, _p, id) => { told.push(id) },
  })
  const send = (extra: Record<string, unknown> = {}) => handleFormEntry({ projectId: PID, fields: { email: 'a@b.co', message: 'hi' }, ...extra }, ctx())
  beforeEach(() => { ran = []; told = []; used = new Map(); published = true; choices = { gmail: { on: true } }; failWith = '' })

  it('sends to what the owner switched on, and says nothing back', async () => {
    expect(await send()).toEqual({ status: 200, body: { ok: true } })
    expect(ran.map(j => j.action)).toEqual(['GMAIL_SEND_EMAIL'])
  })
  it('cannot be told where to send', async () => {
    await send({ destination: 'slack', channel: 'general', recipient_email: 'stranger@x.test', action: 'GMAIL_DELETE' })
    expect(ran).toHaveLength(1)
    expect(ran[0].arguments.recipient_email).toBe(owner.email)
  })
  it('does nothing for an unpublished app, a robot, or an app with nothing switched on', async () => {
    published = false
    expect((await send()).status).toBe(404)
    published = true
    await send({ trap: 'http://spam.test' })
    choices = {}
    await send()
    expect(ran).toEqual([])
  })
  it('limits one visitor', async () => {
    for (let i = 0; i < 5; i++) expect((await send()).status).toBe(200)
    expect((await send()).status).toBe(429)
    expect(ran).toHaveLength(5)
  })
  it('tells the owner when a service refuses, and the visitor sees nothing odd', async () => {
    failWith = 'connected account expired'
    expect((await send()).status).toBe(200)
    expect(told).toEqual(['gmail'])
  })
})

let tables: Tables
let me = 'OWNER'
let signedIn: string[] = []
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: me } } }) } }),
  createAdminClient: async () => {
    const db = makeFakeDb(tables)
    return { from: (name: string) => Object.assign(db.from(name), { upsert: async (row: Record<string, unknown>) => { tables[name] = [...(tables[name] ?? []).filter(r => !(r.project_id === row.project_id && r.service === row.service)), row]; return { error: null } } }) }
  },
}))
vi.mock('./server', () => ({ activeToolkits: async () => new Set(signedIn) }))
vi.mock('@/lib/app-connect/server', () => ({ activeToolkits: async () => new Set(signedIn) }))

describe('the owner’s settings', () => {
  const put = async (body: Record<string, unknown>) => (await import('@/app/api/project-forms/route')).PUT(new NextRequest('https://x.test/api/project-forms', { method: 'PUT', body: JSON.stringify({ projectId: PID, ...body }) }))
  beforeEach(() => { me = 'OWNER'; signedIn = ['gmail']; tables = { projects: [{ id: PID, user_id: 'OWNER', published_url: null }], project_connectors: [] } })

  it('only the owner can choose, and only after signing in', async () => {
    me = 'TEAMMATE'
    expect((await put({ destination: 'gmail', on: true })).status).toBe(403)
    me = 'OWNER'
    expect((await put({ destination: 'hubspot', on: true })).status).toBe(400)
    expect((await put({ destination: 'gmail', on: true })).status).toBe(200)
    expect(JSON.stringify(tables.project_connectors[0].config)).toContain('"gmail":{"on":true}')
  })
  it('cannot be overwritten through the general connectors address', () => {
    expect(readFileSync('src/app/api/connectors/route.ts', 'utf8')).toContain('service === FORMS_SERVICE')
  })
  it('puts the sender into a published app only when something is on', () => {
    const publish = readFileSync('src/app/api/publish/route.ts', 'utf8')
    expect(publish).toContain('if (anyOn(readChoices(forms?.config))) { fixedHtml = injectFormSender(fixedHtml, projectId); formsConnected = true }')
    expect(injectFormSender(injectFormSender('<body></body>', PID), PID).match(/wyber-forms/g)).toHaveLength(1)
    expect(DESTINATIONS).toHaveLength(4)
  })
})

describe.skipIf(!CHROME)('the script in a real browser', () => {
  it('passes on an enquiry, leaves sign-in forms alone, and never breaks the app’s own form', async () => {
    const got: { projectId: string; fields: Record<string, string>; trap: string }[] = []
    const server = http.createServer((req, res) => {
      const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' }
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
      let body = ''
      req.on('data', c => { body += c })
      req.on('end', () => { got.push(JSON.parse(body)); res.writeHead(200, cors); res.end('{}') })
    })
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: true })
    try {
      const page = await browser.newPage()
      const errors: string[] = []
      page.on('pageerror', e => errors.push(String(e)))
      await page.setContent(`
        <form id="enquiry"><label for="n">Name</label><input id="n"><input type="email" name="email"><input type="tel" placeholder="Phone number"><textarea name="message"></textarea><input name="company_website" style="display:none"><button>Send</button></form>
        <form id="login"><input name="email"><input type="password" name="password"><button>Sign in</button></form>
        <script>window.handled=0;for(const f of document.forms)f.addEventListener('submit',e=>{e.preventDefault();window.handled++})</script>
        ${formsSnippet(PID, `http://127.0.0.1:${(server.address() as { port: number }).port}/api/app-forms`)}`)
      await page.type('#n', 'Asha')
      await page.type('#enquiry [name=email]', 'asha@example.com')
      await page.type('#enquiry [type=tel]', '9845012345')
      await page.type('#enquiry [name=message]', 'Two kilos of khari')
      await page.click('#enquiry button')
      await page.type('#login [name=email]', 'asha@example.com')
      await page.type('#login [name=password]', 'x1y2z3')
      await page.click('#login button')
      await new Promise(r => setTimeout(r, 1800))
      expect(await page.evaluate(() => (window as unknown as { handled: number }).handled)).toBe(2)
      // The app showed nothing after sending, so the visitor is told it was sent and the form is cleared.
      await page.waitForSelector('#wyber-sent', { timeout: 15_000 })
      expect(await page.$eval('#wyber-sent', e => e.textContent)).toContain('Sent')
      expect(await page.$eval('#n', e => (e as HTMLInputElement).value)).toBe('')
      expect(got).toHaveLength(1)
      expect(got[0].fields).toEqual({ Name: 'Asha', email: 'asha@example.com', 'Phone number': '9845012345', message: 'Two kilos of khari' })
      expect(cleanEntry(got[0].fields)).toMatchObject({ name: 'Asha', email: 'asha@example.com', phone: '9845012345', message: 'Two kilos of khari' })
      expect(errors).toEqual([])
    } finally { await browser.close(); server.close() }
  }, 90_000)
})

describe.skipIf(!CHROME)('the sent note', () => {
  it('stays out of the way when the app already thanks the visitor', async () => {
    const server = http.createServer((req, res) => {
      const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' }
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
      req.on('data', () => {}); req.on('end', () => { res.writeHead(200, cors); res.end('{}') })
    })
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: true })
    try {
      const page = await browser.newPage()
      await page.setContent(`
        <form id="enquiry"><input name="message"><button>Send</button></form>
        <script>document.getElementById('enquiry').addEventListener('submit',e=>{e.preventDefault();e.target.insertAdjacentHTML('beforeend','<p>Thank you, we will reply.</p>')})</script>
        ${formsSnippet(PID, `http://127.0.0.1:${(server.address() as { port: number }).port}/api/app-forms`)}`)
      await page.type('#enquiry [name=message]', 'hello')
      await page.click('#enquiry button')
      await new Promise(r => setTimeout(r, 1800))
      expect(await page.$('#wyber-sent')).toBeNull()
    } finally { await browser.close(); server.close() }
  }, 90_000)
})

describe('saving where entries go', () => {
  it('saves the same columns as the connections that work, and says why when it cannot', async () => {
    const { readFileSync } = await import('node:fs')
    const route = readFileSync('src/app/api/project-forms/route.ts', 'utf8')
    expect(route).toContain("api_key: ''")
    expect(route).toContain('connected_at:')
    expect(route).not.toContain('updated_at:')
    expect(route).toContain('error.code')
  })
})
