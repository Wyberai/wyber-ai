// node apps-full/dealtide/test.mjs [screenshot folder] — rules first, then the real screens.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { build } from './app.mjs'

const dataDir = mkdtempSync(join(tmpdir(), 'dealtide-'))
const app = build({ dataDir, port: 0 })
const base = `http://127.0.0.1:${await app.listen()}`
let cookie = ''
const call = async (path, method = 'GET', body, headers = {}) => {
  const res = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers }, body: body && JSON.stringify(body) })
  return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie')?.split(';')[0] }
}
let passed = 0
const test = async (name, fn) => { try { await fn(); passed++ } catch (e) { console.log('FAILED:', name, '\n ', e.message); process.exitCode = 1 } }
let rep, repId, dealId

await test('nothing is readable signed out', async () => {
  for (const p of ['/api/board', '/api/contacts', '/api/forecast', '/api/tasks', '/api/deals/d0']) assert.equal((await call(p)).status, 401, p)
})
await test('owner setup', async () => { cookie = (await call('/api/setup', 'POST', { name: 'Owner', email: 'owner@example.test', password: 'long-enough-1' })).cookie; assert.ok(cookie) })
await test('a deal creates its company and contact once', async () => {
  const a = (await call('/api/deals', 'POST', { title: 'One', value: 500000, company: 'Acme', contact: 'Jo', email: 'jo@example.test' })).body
  const b = (await call('/api/deals', 'POST', { title: 'Two', value: 1, company: 'acme', email: 'jo@example.test' })).body
  dealId = a.id
  assert.equal(a.companyId, b.companyId); assert.equal(a.contactId, b.contactId)
})
await test('bad values refused', async () => {
  for (const x of [{ title: '' }, { title: 'x', value: -1 }, { title: 'x', value: 1.5 }, { title: 'x', stageId: 'nope' }, { title: 'x', closeDate: 'soon' }]) assert.notEqual((await call('/api/deals', 'POST', x)).status, 200, JSON.stringify(x))
})
await test('moving and ordering', async () => {
  await call('/api/deals/d0', 'PATCH', { stageId: 'talk' })
  await call('/api/deals/' + dealId, 'PATCH', { stageId: 'talk', before: 'd0' })
  const talk = (await call('/api/board')).body.deals.filter((d) => d.stageId === 'talk').map((d) => d.id)
  assert.ok(talk.indexOf(dealId) < talk.indexOf('d0'))
})
await test('lost needs a reason; closed deals do not move', async () => {
  assert.equal((await call('/api/deals/d0', 'PATCH', { status: 'lost' })).status, 400)
  assert.equal((await call('/api/deals/d0', 'PATCH', { status: 'lost', lostReason: 'Price' })).status, 200)
  assert.equal((await call('/api/deals/d0', 'PATCH', { stageId: 'lead' })).status, 409)
  await call('/api/deals/d1', 'PATCH', { status: 'won' })
})
await test('forecast adds up', async () => {
  const f = (await call('/api/forecast')).body
  assert.equal(f.winRate, 50); assert.equal(f.wonValue, 4200000)
  assert.equal(f.openValue, f.byStage.reduce((n, s) => n + s.value, 0))
  assert.equal(f.lostReasons[0].name, 'Price')
})
await test('follow-ups', async () => {
  const { id } = (await call(`/api/deals/${dealId}/activities`, 'POST', { kind: 'task', body: 'Ring Jo', due: '2020-01-01' })).body
  assert.equal((await call('/api/tasks')).body[0].body, 'Ring Jo')
  await call('/api/activities/' + id, 'PATCH', { done: true })
  assert.ok(!(await call('/api/tasks')).body.some((t) => t.id === id))
})
await test('a rep cannot change the owner’s deal or settings', async () => {
  await call('/api/people', 'POST', { name: 'Rep', email: 'rep@example.test', password: 'long-enough-2' })
  rep = (await call('/api/login', 'POST', { email: 'rep@example.test', password: 'long-enough-2' }, { cookie: '' })).cookie
  repId = (await call('/api/me', 'GET', null, { cookie: rep })).body.user.id
  const as = { cookie: rep }
  assert.equal((await call('/api/deals/' + dealId, 'PATCH', { value: 1 }, as)).status, 403)
  assert.equal((await call('/api/deals/d2', 'PATCH', { value: 100 }, as)).status, 200, 'unassigned is open to anyone')
  assert.equal((await call('/api/deals/' + dealId, 'DELETE', null, as)).status, 403)
  assert.equal((await call('/api/settings', 'PATCH', { company: 'x', currency: 'USD' }, as)).status, 403)
})
await test('import skips duplicates and bad rows', async () => {
  const r = (await call('/api/import', 'POST', { rows: [{ name: 'New Person', email: 'new@example.test' }, { name: 'Jo', email: 'jo@example.test' }, { name: 'Bad', email: 'nope' }] })).body
  assert.deepEqual(r, { added: 1, skipped: 2 })
})
await test('website enquiry becomes a lead with a task; bots are dropped', async () => {
  const count = async () => (await call('/api/board')).body.deals.length
  const before = await count()
  assert.equal((await call('/api/public/lead', 'POST', { name: 'Visitor', email: 'v@example.test', message: 'Hello' }, { cookie: '' })).status, 200)
  await call('/api/public/lead', 'POST', { name: 'Bot', email: 'b@example.test', website: 'spam' }, { cookie: '' })
  assert.equal(await count(), before + 1)
  assert.ok((await call('/api/tasks')).body.some((t) => t.body === 'Reply to Visitor'))
})
await test('removing a rep ends their sign-in', async () => {
  await call('/api/deals/d3', 'PATCH', { ownerId: repId })
  await call('/api/people/' + repId, 'DELETE')
  assert.equal((await call('/api/board', 'GET', null, { cookie: rep })).status, 401)
  assert.equal((await call('/api/deals/d3')).body.ownerId, null)
})
await test('a stage with deals cannot be deleted', async () => assert.equal((await call('/api/stages/talk', 'DELETE')).status, 409))
await test('API key and MCP', async () => {
  const { key } = (await call('/api/keys', 'POST', { label: 't' })).body
  const auth = { authorization: 'Bearer ' + key, cookie: '' }
  const mcp = async (name, args) => (await call('/mcp', 'POST', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, auth)).body.result
  assert.ok(!(await mcp('create_deal', { title: 'From assistant', value: 100 })).isError)
  assert.equal((await mcp('move_deal', { id: 'missing' })).isError, true)
  assert.equal((await call('/api/board', 'GET', null, auth)).status, 200)
})

// ── Screens ──
const shots = process.argv[2]
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const puppeteer = createRequire(join(root, 'package.json'))('puppeteer-core')
const browser = await puppeteer.launch({ executablePath: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync), headless: true })
await test('screens work at desktop and phone width', async () => {
  const page = await browser.newPage()
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`))
  await page.setViewport({ width: 1280, height: 860 })
  await page.setCookie({ name: 'sid', value: cookie.slice(4), url: base })
  await page.goto(base, { waitUntil: 'networkidle0' })
  const click = async (text, scope = 'button') => {
    await page.waitForFunction((t, s) => [...document.querySelectorAll(s)].some((e) => e.textContent.trim().startsWith(t)), { timeout: 8000 }, text, scope)
    await page.evaluate((t, s) => [...document.querySelectorAll(s)].find((e) => e.textContent.trim().startsWith(t)).click(), text, scope)
    await new Promise((r) => setTimeout(r, 500))
  }
  const has = (t) => page.waitForFunction((t) => document.body.innerText.includes(t), { timeout: 8000 }, t)
  const shot = (n) => shots && page.screenshot({ path: join(shots, `dealtide-${n}.jpg`), type: 'jpeg', quality: 70 })
  await click('New deal')
  await page.type('dialog [name=title]', 'Screen test deal')
  await click('Add deal', 'dialog button')
  await has('Screen test deal')
  await shot('pipeline')
  await click('Screen test deal', 'button.deal')
  await page.type('dialog textarea', 'Spoke on the phone')
  await click('Add', 'dialog form button')
  await has('Spoke on the phone')
  await click('Mark won', 'dialog button')
  await page.keyboard.press('Escape')
  for (const [name, expect] of [['Follow-ups', 'Reply to Visitor'], ['Contacts', 'jo@example.test'], ['Forecast', 'Weighted by chance'], ['Settings', 'Pipeline stages']]) {
    await click(name, 'header button'); await has(expect); await shot(name.toLowerCase())
  }
  await page.setViewport({ width: 390, height: 800, isMobile: true, hasTouch: true })
  for (const url of ['/', '/?enquire']) {
    await page.goto(base + url, { waitUntil: 'networkidle0' })
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 2, url + ' scrolls sideways')
  }
  await shot('enquiry-phone')
  assert.deepEqual(problems, [])
})

await browser.close()
app.server.closeAllConnections()
await app.close()
rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
console.log(`${passed} checks passed${process.exitCode ? ', with failures' : ''}`)
