import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-13T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let sam, P, D
const till = () => ok('/api/till')
const sell = (qty, method = 'cash', extra = {}, cookie) => ok('/api/sales', 'POST', { method, items: [{ id: P, qty, price: 1 }], ...extra }, cookie ? { cookie } : {})

await test('the price comes from the list', async () => {
  await ok('/api/products', 'POST', { name: 'Loaf', price: 400, stock: 10 })
  P = (await till()).products[0].id
  await refused(409, '/api/sales', 'POST', { method: 'cash', items: [{ id: P, qty: 1 }] })
  await ok('/api/days', 'POST', { market: 'Square', float: 2000 })
  await refused(409, '/api/days', 'POST', { market: 'x' })
  assert.equal((await sell(2)).total, 800)
  await refused(409, '/api/sales', 'POST', { method: 'cash', items: [{ id: P, qty: 9 }] })
  assert.equal((await till()).products[0].stock, 8)
})
await test('a sale sent twice counts once; voiding restocks', async () => {
  sam = await h.staff()
  await sell(1, 'card', { ref: 'abc' }, sam)
  assert.equal((await sell(1, 'card', { ref: 'abc' }, sam)).again, true)
  let d = await till()
  assert.deepEqual([d.day.total, d.day.by.card, d.products[0].stock], [1200, 400, 7])
  await ok(`/api/sales/${d.day.sales.find((s) => s.method === 'card').id}/void`, 'POST', {})
  d = await till()
  assert.deepEqual([d.day.total, d.products[0].stock, d.day.expected], [800, 8, 2800])
  D = d.day.id
})
await test('count, then bank', async () => {
  await refused(409, `/api/days/${D}/bank`, 'POST', {})
  await ok(`/api/days/${D}/count`, 'POST', { counted: 2750 }, { cookie: sam })
  await refused(403, `/api/days/${D}/bank`, 'POST', {}, { cookie: sam })
  await refused(403, '/api/products', 'POST', { name: 'x', price: 1 }, { cookie: sam })
  await ok(`/api/days/${D}/bank`, 'POST', {})
  await refused(409, `/api/days/${D}/count`, 'POST', { counted: 1 })
  const p = (await till()).past[0]
  assert.deepEqual([p.difference, p.stage], [-50, 'banked'])
})
await test('export and MCP', async () => { assert.equal((await ok('/api/export')).rows.length, 3); const mcp = await h.mcp(); assert.ok((await mcp('stall_takings', {})).content[0].text.includes('low_stock')) })
await ok('/api/days', 'POST', { market: 'Harbour', float: 0 })
await h.screens([['Day', 'Harbour'], ['Stock', 'Running low'], ['Me⚙', 'home screen'], ['Till', 'This sale']])
await h.done()
