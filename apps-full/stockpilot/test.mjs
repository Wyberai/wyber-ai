import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build)
const { test, ok, refused } = h
await h.owner()
const item = async (id) => (await ok('/api/products')).find((p) => p.id === id)
const move = (body) => ok('/api/moves', 'POST', { locationId: 'main', productId: 'p1', ...body })

await test('stock is the sum of movements and never negative', async () => {
  await move({ kind: 'issue', qty: 40 })
  assert.equal((await item('p1')).stock, 100)
  await refused(409, '/api/moves', 'POST', { kind: 'issue', qty: 101, productId: 'p1', locationId: 'main' })
  await refused(409, '/api/moves', 'POST', { kind: 'issue', qty: 1, productId: 'p1', locationId: 'van' })
})
await test('transfer keeps the total', async () => {
  await move({ kind: 'transfer', toId: 'van', qty: 30 })
  const hist = await ok('/api/products/p1/history')
  assert.deepEqual(Object.fromEntries(hist.byLocation.map((l) => [l.id, l.stock])), { main: 70, van: 30 })
  assert.equal((await item('p1')).stock, 100)
  await refused(400, '/api/moves', 'POST', { kind: 'transfer', toId: 'main', qty: 1, productId: 'p1', locationId: 'main' })
})
await test('receiving averages the cost', async () => {
  await move({ kind: 'receive', qty: 100, cost: 55 })
  assert.equal((await item('p1')).cost, 50)
})
await test('a count records only the difference', async () => {
  await move({ kind: 'count', qty: 165 })
  assert.equal((await item('p1')).stock, 195)
  assert.equal((await ok('/api/products/p1/history')).moves[0].qty, -5)
})
let orderId
await test('reorder drafts one order per supplier, once', async () => {
  assert.deepEqual(await ok('/api/reorder', 'POST', {}), { drafted: 1 })
  assert.deepEqual(await ok('/api/reorder', 'POST', {}), { drafted: 0 })
  const [o] = await ok('/api/orders')
  assert.equal(o.lines.length, 2); orderId = o.id
})
await test('goods arrive in parts, never more than ordered', async () => {
  await refused(409, `/api/orders/${orderId}/receive`, 'POST', { locationId: 'main', lines: {} })
  await ok(`/api/orders/${orderId}/send`, 'POST', {})
  const [o] = await ok('/api/orders')
  const tape = o.lines.find((l) => l.sku === 'TAPE-48')
  await refused(400, `/api/orders/${orderId}/receive`, 'POST', { locationId: 'main', lines: { [tape.id]: tape.qty + 1 } })
  await ok(`/api/orders/${orderId}/receive`, 'POST', { locationId: 'main', lines: { [tape.id]: 50 } })
  assert.equal((await item('p3')).stock, 50); assert.equal((await item('p3')).incoming, 46)
  assert.equal((await ok('/api/orders'))[0].status, 'part')
})
await test('SKUs are unique and stocked items cannot be archived', async () => {
  await refused(409, '/api/products', 'POST', { sku: 'box-s', name: 'x' })
  await refused(409, '/api/products/p1', 'DELETE')
})
await test('staff rights and MCP', async () => {
  const as = { cookie: await h.staff() }
  await ok('/api/products', 'GET', null, as)
  await refused(403, '/api/locations', 'POST', { name: 'x' }, as)
  const mcp = await h.mcp()
  assert.ok(!(await mcp('record_movement', { kind: 'issue', productId: 'CAB-USB', locationId: 'main', qty: 4 })).isError)
  assert.equal((await mcp('record_movement', { kind: 'issue', productId: 'CAB-USB', locationId: 'main', qty: 999 })).isError, true)
})
await h.screens([['Purchase orders', 'Halden'], ['Suppliers', 'Brightwire'], ['Reports', 'Stock at cost'], ['Settings', 'Delivery van'], ['Stock', 'BOX-S']], { extra: async ({ click, has, shot }) => { await click('BOX-S', 'td'); await has('Record movement'); await shot('stockpilot-product') } })
await h.done()
