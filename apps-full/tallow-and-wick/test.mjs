import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, S
const out = { cookie: '' }
const buy = async (basket, name = 'N') => (await ok('/api/public/orders', 'POST', { name, address: 'a', email: 'n@example.test', basket }, out)).token
const shop = () => ok('/api/workshop')
const act = (oid, what) => ok(`/api/orders/${oid}`, 'POST', { what }, { cookie: sam })
const mine = () => ok('/api/public/order/' + token, 'GET', null, out)

await test('prices and postage are worked out here', async () => {
  S = (await ok('/api/public/shop', 'GET', null, out)).scents
  token = await buy([{ scent: S[0].id, size: 'Large', qty: 1, price: 1 }])
  assert.equal((await mine()).total, 2995)
  const big = await buy([{ scent: S[0].id, size: 'Large', qty: 2 }])
  assert.equal((await ok('/api/public/order/' + big, 'GET', null, out)).total, 5200)
  await refused(400, '/api/public/orders', 'POST', { name: 'x', address: 'a', email: 'x@example.test', basket: [{ scent: S[0].id, size: 'Huge', qty: 1 }] }, out)
})
await test('only paid orders are poured, with enough stock', async () => {
  sam = await h.staff()
  assert.equal((await shop()).pour.list.length, 0)
  const [a, b] = (await shop()).orders
  await act(a.id, 'paid')
  await act(b.id, 'paid')
  const p = (await shop()).pour
  assert.deepEqual([p.wax, p.list[0].qty, p.short], [660, 3, []])
  await refused(409, `/api/orders/${a.id}`, 'POST', { what: 'posted' })
  await ok('/api/pour', 'POST', {}, { cookie: sam })
  const d = await shop()
  assert.equal(d.wax, 7340)
  assert.equal(d.scents[0].oil, 900 - 53)
  await act(a.id, 'posted')
  await refused(409, `/api/orders/${b.id}`, 'POST', { what: 'cancel' })
})
await test('a shortage stops the pour', async () => {
  token = await buy([{ scent: S[4].id, size: 'Large', qty: 24 }, { scent: S[4].id, size: 'Refill', qty: 24 }], 'Zed')
  const o = (await shop()).orders.find((x) => x.name === 'Zed')
  await act(o.id, 'paid')
  assert.deepEqual((await shop()).pour.short, ['wax', 'Rain on Stone oil'])
  await refused(409, '/api/pour', 'POST', {})
  await ok('/api/stock', 'POST', { scent: 'wax', grams: 10000 }, { cookie: sam })
  await ok('/api/stock', 'POST', { scent: S[4].id, grams: 500 }, { cookie: sam })
  await ok('/api/pour', 'POST', {}, { cookie: sam })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('pour_list', {})).content[0].text; assert.ok(t.includes('wax_grams') && !t.includes('@')) })
await h.screens([['Orders', 'Zed'], ['Admin', 'API keys'], ['Pour', 'Delivery in']], { start: '/?admin', publicPages: ['/?order=' + token] })
await h.done()
