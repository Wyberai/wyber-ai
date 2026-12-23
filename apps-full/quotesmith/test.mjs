import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let clock = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
const body = { customer: 'Pat', email: 'pat@example.test', title: 'Shelves', tax: 10, deposit: 50, lines: [{ name: 'Shelf', qty: 2, price: 5000, cost: 3000 }, { name: 'Paint', qty: 1, price: 2000, optional: true }] }
let n, token

await test('options are not charged until chosen', async () => {
  n = (await ok('/api/quotes', 'POST', body)).number
  const q = await ok('/api/quotes/' + n)
  assert.equal(q.total, 11000); assert.equal(q.margin, 40); token = q.token
  await refused(404, '/api/public/quote/' + token, 'GET', null, out)
})
await test('customer sees no costs; viewing is recorded', async () => {
  await ok(`/api/quotes/${n}/send`, 'POST', {})
  const v = await ok('/api/public/quote/' + token, 'GET', null, out)
  assert.ok(!/cost|margin/.test(JSON.stringify(v)))
  assert.equal((await ok('/api/quotes/' + n)).status, 'viewed')
})
await test('changing a sent quote makes a new version', async () => {
  await ok('/api/quotes/' + n, 'PATCH', { ...body, lines: [{ name: 'Shelf', qty: 3, price: 5000 }, body.lines[1]] })
  const q = await ok('/api/quotes/' + n)
  assert.equal(q.version, 2); assert.equal(q.history[0].total, 11000); assert.equal(q.status, 'draft')
  await ok(`/api/quotes/${n}/send`, 'POST', {})
  await refused(409, '/api/public/quote/' + token, 'POST', { accept: true, signed: 'Pat', version: 1 }, out)
})
await test('accepting needs a name and locks the quote', async () => {
  const v = await ok('/api/public/quote/' + token, 'GET', null, out)
  await refused(400, '/api/public/quote/' + token, 'POST', { accept: true, version: 2 }, out)
  const done = await ok('/api/public/quote/' + token, 'POST', { accept: true, signed: 'Pat P', version: 2, options: [v.lines[1].id] }, out)
  assert.equal(done.total, 18700); assert.equal(done.depositDue, 9350)
  await refused(409, '/api/quotes/' + n, 'PATCH', body)
  await refused(409, '/api/quotes/' + n, 'DELETE')
})
await test('old quotes expire', async () => {
  const m = (await ok('/api/quotes', 'POST', body)).number
  await ok(`/api/quotes/${m}/send`, 'POST', {})
  const t = (await ok('/api/quotes/' + m)).token
  clock = new Date('2027-05-01T10:00:00')
  await refused(409, '/api/public/quote/' + t, 'POST', { accept: true, signed: 'x', version: 1 }, out)
  assert.equal((await ok('/api/report')).rate, 100)
})
await test('staff quote but cannot see reports', async () => { const as = { cookie: await h.staff() }; await ok('/api/quotes', 'POST', body, as); await refused(403, '/api/report', 'GET', null, as); await refused(403, '/api/items', 'POST', { name: 'x', price: 1 }, as) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('list_quotes', {})).isError) })
await h.screens([['Price book', 'Oak worktop'], ['Reports', 'Win rate'], ['Settings', 'Webhooks'], ['Quotes', 'Shelves']], { publicPages: ['/?quote=' + token] })
await h.done()
