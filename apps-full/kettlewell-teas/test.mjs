import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let T, token
const order = (items, extra, status) => { const body = { name: 'N', email: 'n@example.test', address: 'a', items, ...extra }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }
const counter = () => ok('/api/counter')
const act = (t, body, status) => (status ? refused(status, '/api/public/order/' + t, 'POST', body, out) : ok('/api/public/order/' + t, 'POST', body, out))

await test('oldest lot goes first', async () => {
  await ok('/api/teas', 'POST', { name: 'Assam', kind: 'Black', origin: 'India', notes: 'malt', temp: 95, secs: 200, per100: 1000 })
  T = (await counter()).teas[0].id
  await ok('/api/lots', 'POST', { tea: T, code: 'NEW', grams: 500, best_before: '2028-01-01' })
  await ok('/api/lots', 'POST', { tea: T, code: 'OLD', grams: 120, best_before: '2027-09-01' })
  await refused(400, '/api/lots', 'POST', { tea: T, code: 'X', grams: 1, best_before: '2027-01-01' })
  const r = await order([{ tea: T, grams: 250, qty: 1 }])
  token = r.token
  assert.deepEqual([r.goods, r.post], [2300, 450])
  assert.equal((await counter()).orders[0].lines[0].lots, 'OLD:120 NEW:130')
})
await test('free post over the threshold; no overselling', async () => {
  assert.equal((await order([{ tea: T, grams: 100, qty: 1 }])).post, 450)
  await order([{ tea: T, grams: 250, qty: 2 }], {}, 409)
  await order([{ tea: T, grams: 75, qty: 1 }], {}, 409)
  assert.equal((await counter()).teas[0].stock, 270)
  const c = (await counter()).orders.find((o) => o.lines[0].grams === 100)
  await ok(`/api/orders/${c.id}/cancel`, 'POST', {})
  assert.equal((await counter()).teas[0].stock, 370)
})
await test('paid, posted, then rated', async () => {
  const o = (await counter()).orders.find((x) => x.state === 'new')
  await refused(409, `/api/orders/${o.id}/post`, 'POST', {})
  await act(token, { action: 'rate', tea: T, stars: 5 }, 409)
  await ok(`/api/orders/${o.id}/paid`, 'POST', {})
  await ok(`/api/orders/${o.id}/post`, 'POST', {})
  await act(token, { action: 'rate', tea: T, stars: 4 })
  assert.equal((await ok('/api/public/teas', 'GET', null, out)).teas[0].stars, 4)
})
await test('a subscription renews, or says it is delayed', async () => {
  const s = await order([{ tea: T, grams: 100, qty: 1 }], { every: 4 })
  assert.equal(s.goods, 900)
  time = new Date('2027-03-29T09:00:00')
  const c = await counter()
  assert.equal(c.orders.length, 4)
  assert.equal(c.teas[0].stock, 170)
  time = new Date('2027-04-26T09:00:00')
  await counter()
  time = new Date('2027-05-24T09:00:00')
  assert.equal((await counter()).orders.length, 5)
  await act(s.token, { action: 'stop' }, 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('stock_to_watch', {})).content[0].text.includes('Assam')) })
await h.screens([['Stock', 'A delivery'], ['Settings', 'Webhooks'], ['Orders', 'KT1001']], { publicPages: ['/?shop', '/?order=' + token] })
await h.done()
