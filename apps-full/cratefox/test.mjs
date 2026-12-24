import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
const shop = () => ok('/api/public/shop', 'GET', null, out)
let oil, salt, honey, first
const order = (items, status) => { const body = { name: 'N', email: 'n@example.test', address: 'a', postcode: 'x', items }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }
const one = async () => (await ok('/api/shop')).orders[0]

await test('dispatch day respects the cut-off', async () => {
  assert.equal((await shop()).dispatch, '2027-03-04')
  time = new Date('2027-03-03T09:00:00')
  assert.equal((await shop()).dispatch, '2027-03-11')
  time = new Date('2027-03-01T09:00:00')
  const p = (await shop()).products
  ;[oil, salt, honey] = ['Smoked chilli oil', 'Sea salt flakes', 'Wildflower honey'].map((n) => p.find((x) => x.name === n).id)
})
await test('stock is reserved and cannot go below nothing', async () => {
  first = await order([{ product: oil, qty: 3 }])
  await order([{ product: oil, qty: 1 }], 409)
  await order([{ product: honey, qty: 1 }, { product: salt, qty: 1 }], 409)
  assert.equal((await ok('/api/shop')).products.find((p) => p.id === honey).stock, 24)
})
await test('delivery is free over the threshold', async () => {
  const v = await ok('/api/public/order/' + first.token, 'GET', null, out)
  assert.equal(v.delivery, 595)
  const t = await order([{ product: honey, qty: 5 }])
  assert.equal((await ok('/api/public/order/' + t.token, 'GET', null, out)).delivery, 0)
})
await test('ship only once paid', async () => {
  const o = await one()
  await refused(409, `/api/orders/${o.id}/ship`, 'POST', { tracking: 'T1' })
  await ok(`/api/orders/${o.id}/paid`, 'POST', {})
  await ok(`/api/orders/${o.id}/ship`, 'POST', { tracking: 'T1' })
  await refused(409, `/api/public/order/${first.token}/cancel`, 'POST', {}, out)
})
await test('people waiting hear when it is back, once', async () => {
  await ok('/api/public/wait', 'POST', { product: salt, email: 'w@example.test' }, out)
  await refused(409, '/api/public/wait', 'POST', { product: honey, email: 'w@example.test' }, out)
  await ok(`/api/products/${salt}/restock`, 'POST', { add: 5 })
  await ok(`/api/products/${salt}/restock`, 'POST', { add: 5 })
  assert.equal((await ok('/api/outbox')).filter((m) => m.recipient === 'w@example.test').length, 1)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('stock', {})).content[0].text.includes(first.token)) })
await h.screens([['Stock', 'Sea salt'], ['Settings', 'Webhooks'], ['Dispatch', 'Pick this']], { publicPages: ['/?shop', '/?order=' + first.token] })
await h.done()
