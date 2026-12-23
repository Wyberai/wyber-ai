import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T10:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let pads, token
const yard = () => ok('/api/yard')
const one = async () => (await yard()).parts.find((p) => p.id === pads)
const search = (q) => ok('/api/public/search?' + new URLSearchParams(q), 'GET', null, out)
const hold = (qty, status) => { const body = { part: pads, qty, name: 'N', email: 'n@example.test' }; return status ? refused(status, '/api/public/hold', 'POST', body, out) : ok('/api/public/hold', 'POST', body, out) }

await test('a part is found by vehicle, year or an old number', async () => {
  await ok('/api/parts', 'POST', { sku: 'bp-2', name: 'Pads', bin: 'A1', price: 3000, low: 2, replaces: 'BP-1' })
  pads = (await yard()).parts[0].id
  await ok(`/api/parts/${pads}/fits`, 'POST', { make: 'Ford', model: 'Ka', from_year: 2010, to_year: 2015 })
  assert.equal((await search({ make: 'Ford', year: '2012' })).parts.length, 1)
  assert.equal((await search({ make: 'Ford', year: '2016' })).parts.length, 0)
  assert.equal((await search({ q: 'bp-1' })).parts[0].sku, 'BP-2')
  assert.ok(!('bin' in (await search({ q: 'bp' })).parts[0]))
})
await test('stock cannot go below nothing', async () => {
  await hold(1, 409)
  await ok(`/api/parts/${pads}/stock`, 'POST', { qty: 3, why: 'delivery' })
  token = (await hold(2)).token
  await hold(2, 409)
  await refused(409, `/api/parts/${pads}/stock`, 'POST', { qty: -2, why: 'x' })
  await refused(400, `/api/parts/${pads}/stock`, 'POST', { qty: -1 })
})
await test('cancelling puts it back and low parts are listed', async () => {
  assert.equal((await yard()).reorder[0].sku, 'BP-2')
  const o = (await yard()).orders[0]
  await ok(`/api/orders/${o.id}/close`, 'POST', { state: 'cancelled' })
  assert.equal((await one()).stock, 3)
  assert.equal((await yard()).reorder.length, 0)
  await refused(409, `/api/orders/${o.id}/close`, 'POST', { state: 'collected' })
})
await test('a counter sale takes stock at once', async () => {
  const r = await ok('/api/counter', 'POST', { name: 'W', email: 'w@example.test', lines: [{ part: pads, qty: 3 }] })
  assert.equal(r.total, 9000)
  assert.equal((await one()).stage, 'order in')
  assert.equal((await yard()).moves[0].qty, -3)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('reorder_list', {})).content[0].text.includes(token)) })
await h.screens([['Stock', 'Movements'], ['Settings', 'Webhooks'], ['Counter', 'BP-2']], { publicPages: ['/?find', '/?order=' + token] })
await h.done()
