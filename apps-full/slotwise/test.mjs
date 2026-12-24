// node apps-full/slotwise/test.mjs  — rules, permissions and integrations.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { createHmac } from 'node:crypto'
import { build } from './app.mjs'

const dataDir = mkdtempSync(join(tmpdir(), 'slotwise-'))
// A fixed Monday morning, so results do not depend on when the test runs.
const app = build({ dataDir, port: 0, now: () => new Date('2027-03-01T08:00:00') })
const base = `http://127.0.0.1:${await app.listen()}`
let cookie = ''
const call = async (path, method = 'GET', body, headers = {}) => {
  const res = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers }, body: body && JSON.stringify(body) })
  return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie')?.split(';')[0] }
}
let passed = 0
const test = async (name, fn) => { try { await fn(); passed++ } catch (e) { console.log('FAILED:', name, '\n ', e.message); process.exitCode = 1 } }

const hooks = []
const receiver = createServer((req, res) => { let raw = ''; req.on('data', (c) => (raw += c)); req.on('end', () => { hooks.push({ raw, signature: req.headers['x-signature'] }); res.end() }) })
await new Promise((r) => receiver.listen(0, '127.0.0.1', r))

const client = { name: 'Pat Lee', email: 'pat@example.test', phone: '555' }
const visit = { serviceId: 'cut', staffId: 'maya', date: '2027-03-02', start: 600 }
let token, bookingId, secret

await test('pages are served', async () => {
  for (const p of ['/', '/app.js', '/kit.js', '/style.css']) assert.equal((await fetch(base + p)).status, 200, p)
  assert.equal((await fetch(base + '/..%2fapp.mjs')).status === 200 && (await (await fetch(base + '/..%2fapp.mjs')).text()).includes('createApp'), false)
})
await test('staff data needs sign-in', async () => {
  for (const p of ['/api/bookings?from=2027-03-01', '/api/clients', '/api/settings', '/api/keys', '/api/outbox']) assert.equal((await call(p)).status, 401, p)
})
await test('owner setup once', async () => {
  const first = await call('/api/setup', 'POST', { name: 'Owner', email: 'owner@example.test', password: 'long-enough-1' })
  assert.equal(first.status, 200); cookie = first.cookie
  assert.equal((await call('/api/setup', 'POST', { name: 'X', email: 'x@example.test', password: 'long-enough-1' })).status, 409)
})
await test('webhook registered', async () => {
  const r = await call('/api/webhooks', 'POST', { url: `http://127.0.0.1:${receiver.address().port}/` })
  secret = r.body.secret; assert.ok(secret)
})
await test('free times respect hours and days off', async () => {
  const slots = (await call('/api/public/slots?service=cut&date=2027-03-02&staff=maya')).body
  assert.equal(slots[0].start, 540); assert.equal(slots.at(-1).start, 1005)
  assert.deepEqual((await call('/api/public/slots?service=cut&date=2027-03-07&staff=maya')).body, [], 'Sunday')
})
await test('online booking, and the slot closes', async () => {
  const made = await call('/api/public/book', 'POST', { ...client, ...visit }, { cookie: '' })
  assert.equal(made.status, 200); token = made.body.token; bookingId = made.body.id
  const starts = (await call('/api/public/slots?service=cut&date=2027-03-02&staff=maya')).body.map((s) => s.start)
  assert.ok(!starts.includes(600) && !starts.includes(645) && starts.includes(660) && starts.includes(540), 'length plus tidy-up is blocked')
})
await test('no double booking', async () => {
  assert.equal((await call('/api/public/book', 'POST', { ...client, ...visit, start: 630 })).status, 409)
})
await test('only one of many simultaneous requests wins', async () => {
  const all = await Promise.all(Array.from({ length: 6 }, (_, i) => call('/api/public/book', 'POST', { name: 'R' + i, email: `r${i}@example.test`, ...visit, start: 840 })))
  assert.equal(all.filter((r) => r.status === 200).length, 1)
})
await test('past, off-grid and outside hours refused', async () => {
  for (const x of [{ date: '2027-02-27' }, { start: 607 }, { start: 1020 }]) assert.notEqual((await call('/api/public/book', 'POST', { ...client, ...visit, ...x })).status, 200, JSON.stringify(x))
})
await test('a public booking cannot rename an existing client', async () => {
  await call('/api/public/book', 'POST', { ...client, name: 'Someone Else', ...visit, date: '2027-03-03' }, { cookie: '' })
  assert.equal((await call('/api/clients?q=pat@example.test')).body[0].name, 'Pat Lee')
})
await test('manage link shows one booking and moves it', async () => {
  assert.equal((await call('/api/public/manage/nope')).status, 404)
  assert.equal((await call('/api/public/manage/' + token)).body.changeable, true)
  assert.equal((await call('/api/public/manage/' + token, 'POST', { date: '2027-03-04', start: 720 })).status, 200)
  assert.equal((await call('/api/public/manage/' + token)).body.start, 720)
})
await test('status steps are enforced', async () => {
  assert.equal((await call('/api/bookings/' + bookingId, 'PATCH', { status: 'done' })).status, 409)
  assert.equal((await call('/api/bookings/' + bookingId, 'PATCH', { status: 'arrived' })).status, 200)
  assert.equal((await call('/api/bookings/' + bookingId, 'PATCH', { status: 'done' })).status, 200)
  assert.equal((await call('/api/bookings/' + bookingId, 'PATCH', { start: 780 })).status, 409)
})
await test('time off blocks the diary', async () => {
  await call('/api/timeoff', 'POST', { staffId: 'maya', date: '2027-03-05', start: 540, stop: 1050 })
  assert.deepEqual((await call('/api/public/slots?service=cut&date=2027-03-05&staff=maya')).body, [])
})
await test('reports add up', async () => {
  const r = (await call('/api/reports?from=2027-03-01&to=2027-03-31')).body
  assert.equal(r.revenue, 4200); assert.equal(r.completed, 1)
})
await test('late changes are refused', async () => {
  await call('/api/settings', 'PATCH', { cancel_hours: 168 })
  const made = (await call('/api/bookings', 'POST', { ...client, ...visit, start: 960 })).body
  assert.equal((await call('/api/public/manage/' + made.token, 'POST', { cancel: true })).status, 409)
})
await test('reminders are written once', async () => {
  assert.ok((await call('/api/reminders', 'POST', {})).body.written > 0)
  assert.equal((await call('/api/reminders', 'POST', {})).body.written, 0)
})
await test('a staff sign-in cannot reach owner screens', async () => {
  assert.equal((await call('/api/staff/diego/login', 'POST', { email: 'diego@example.test', password: 'long-enough-2' })).status, 200)
  const d = (await call('/api/login', 'POST', { email: 'diego@example.test', password: 'long-enough-2' }, { cookie: '' })).cookie
  assert.equal((await call('/api/bookings?from=2027-03-02', 'GET', null, { cookie: d })).status, 200)
  for (const [p, m] of [['/api/settings', 'GET'], ['/api/reports?from=2027-03-01&to=2027-03-02', 'GET'], ['/api/keys', 'GET']]) assert.equal((await call(p, m, null, { cookie: d })).status, 403, p)
  assert.equal((await call('/api/services', 'POST', { name: 'x', minutes: 30, price: 1 }, { cookie: d })).status, 403)
})
await test('removing a person ends their sign-in', async () => {
  const d = (await call('/api/login', 'POST', { email: 'diego@example.test', password: 'long-enough-2' }, { cookie: '' })).cookie
  assert.equal((await call('/api/staff/maya', 'DELETE')).status, 409, 'has coming visits')
  const upcoming = (await call('/api/bookings?from=2027-03-01&to=2027-04-30')).body.filter((b) => b.staffId === 'diego' && ['booked', 'confirmed', 'arrived'].includes(b.status))
  for (const b of upcoming) await call('/api/bookings/' + b.id, 'PATCH', { status: 'cancelled' })
  assert.equal((await call('/api/staff/diego', 'DELETE')).status, 200)
  assert.equal((await call('/api/bookings?from=2027-03-02', 'GET', null, { cookie: d })).status, 401)
})
await test('another website cannot act for you', async () => {
  assert.equal((await call('/api/bookings', 'POST', { ...client, ...visit }, { origin: 'https://evil.example' })).status, 403)
})
await test('API key and MCP', async () => {
  const { key } = (await call('/api/keys', 'POST', { label: 'test' })).body
  const auth = { authorization: 'Bearer ' + key, cookie: '' }
  assert.equal((await call('/api/bookings?from=2027-03-02', 'GET', null, auth)).status, 200)
  const mcp = async (method, params) => (await call('/mcp', 'POST', { jsonrpc: '2.0', id: 1, method, params }, auth)).body.result
  assert.ok((await mcp('tools/list')).tools.some((t) => t.name === 'book'))
  const made = await mcp('tools/call', { name: 'book', arguments: { ...client, serviceId: 'blow', date: '2027-03-09', start: 600 } })
  assert.ok(!made.isError, made.content[0].text)
  const clash = await mcp('tools/call', { name: 'book', arguments: { ...client, serviceId: 'blow', staffId: JSON.parse(made.content[0].text).staff.startsWith('Maya') ? 'maya' : 'diego', date: '2027-03-09', start: 600 } })
  assert.equal(clash.isError, true)
  assert.equal((await call('/mcp', 'POST', { method: 'tools/list' }, { cookie: '' })).status, 401)
})
await test('webhooks arrive signed', async () => {
  for (let i = 0; i < 40 && !hooks.length; i++) await new Promise((r) => setTimeout(r, 50))
  assert.ok(hooks.length > 0)
  assert.equal(hooks[0].signature, createHmac('sha256', secret).update(hooks[0].raw).digest('hex'))
})

await test('public booking is rate limited', async () => {
  let last
  for (let i = 0; i < 12; i++) last = (await call('/api/public/book', 'POST', {}, { cookie: '' })).status
  assert.equal(last, 429)
})

receiver.close()
app.server.closeAllConnections()
await app.close()
rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
console.log(`${passed} checks passed${process.exitCode ? ', with failures' : ''}`)
