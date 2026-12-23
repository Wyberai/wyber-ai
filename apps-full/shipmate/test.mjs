import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build)
const { test, ok, refused } = h
await h.owner()
let n, token
const base = { ref: 'A1', name: 'N', email: 'n@example.test', address: 'Addr', items: [{ sku: 'MUG-BLU', qty: 2 }, { sku: 'CDL-SEA', qty: 1 }] }
const post = (what, body) => ok(`/api/orders/${n}/${what}`, 'POST', body ?? {})
const no = (status, what, body) => refused(status, `/api/orders/${n}/${what}`, 'POST', body ?? {})
const stock = async (sku) => (await ok('/api/products')).find((p) => p.sku === sku).stock

await test('stock is reserved and duplicates refused', async () => {
  n = (await ok('/api/orders', 'POST', base)).number
  assert.equal(await stock('MUG-BLU'), 38)
  await refused(409, '/api/orders', 'POST', base)
  await refused(409, '/api/orders', 'POST', { ...base, ref: 'A2', items: [{ sku: 'MUG-BLU', qty: 1 }, { sku: 'CDL-SEA', qty: 9 }] })
  assert.equal(await stock('MUG-BLU'), 38)
})
await test('scanning catches the wrong item and extras', async () => {
  await no(409, 'scan', { sku: 'TOTE-NV' })
  await no(409, 'dispatch', { carrierId: 'c2', tracking: 'T' })
  await post('scan', { sku: 'mug-blu' }); await post('scan', { sku: 'MUG-BLU' })
  await no(409, 'scan', { sku: 'MUG-BLU' })
  assert.equal((await post('scan', { sku: 'CDL-SEA' })).left, 0)
})
await test('carrier must take the weight', async () => {
  const o = await ok('/api/orders/' + n)
  assert.equal(o.grams, 1100); assert.deepEqual(o.options.map((c) => c.id), ['c2', 'c3'])
  token = o.token
  await no(409, 'dispatch', { carrierId: 'c1', tracking: 'T' })
  await post('dispatch', { carrierId: 'c2', tracking: 'TRK1' })
  await no(409, 'cancel')
})
await test('returns restock only what can be sold', async () => {
  await post('return', { sku: 'MUG-BLU', qty: 1, resell: true })
  await post('return', { sku: 'CDL-SEA', qty: 1, resell: false })
  assert.equal(await stock('MUG-BLU'), 39); assert.equal(await stock('CDL-SEA'), 3)
  await no(409, 'return', { sku: 'MUG-BLU', qty: 2, resell: true })
})
await test('cancel puts stock back', async () => {
  const m = (await ok('/api/orders', 'POST', { ...base, ref: 'A3' })).number
  await ok(`/api/orders/${m}/cancel`, 'POST', {})
  assert.equal(await stock('MUG-BLU'), 39)
})
await test('customer page has no address', async () => { const p = await ok('/api/public/parcel/' + token, 'GET', null, { cookie: '' }); assert.equal(p.tracking, 'TRK1'); assert.ok(!('address' in p)) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('orders', {})).content[0].text.includes('Addr')) })
await h.screens([['Pick list', 'Nothing to pick'], ['Stock', 'Navy tote'], ['Carriers', 'Courier'], ['Settings', 'Webhooks'], ['Parcels', 'A1']], { publicPages: ['/?parcel=' + token] })
await h.done()
