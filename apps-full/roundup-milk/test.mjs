import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T05:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let A, B, G, token
const round = () => ok('/api/round')
const houses = () => ok('/api/houses')
const order = (hid, qty, days) => ok(`/api/houses/${hid}/order`, 'POST', { good: G, qty, days })

await test('standing orders make the round', async () => {
  A = (await ok('/api/houses', 'POST', { address: '1 Lane', name: 'A' })).id
  B = (await ok('/api/houses', 'POST', { address: '2 Lane', name: 'B' })).id
  const d = await houses()
  G = d.goods[0].id; token = d.houses[0].token
  await order(A, 2, [3, 4])
  await order(B, 1, [4])
  const r = await round()
  assert.deepEqual([r.stops.length, r.load[0].qty, r.tomorrow[0].qty], [1, 2, 3])
})
await test('order of walking', async () => { await ok(`/api/houses/${B}/up`, 'POST', {}); assert.equal((await houses()).houses[0].id, B) })
await test('delivered is billed, skipped is not', async () => {
  await refused(409, `/api/drops/${B}/delivered`, 'POST', {})
  await ok(`/api/drops/${A}/delivered`, 'POST', {})
  time = new Date('2027-03-11T05:00:00')
  await refused(400, `/api/drops/${A}/skipped`, 'POST', {})
  await ok(`/api/drops/${A}/skipped`, 'POST', { reason: 'Gate' })
  const m = (await houses()).houses.find((x) => x.id === A).month
  assert.deepEqual([m.deliveries, m.total], [1, 240])
})
await test('a price change leaves past bills alone', async () => { await ok('/api/goods', 'POST', { name: 'Whole milk', price: 999 }); assert.equal((await houses()).houses.find((x) => x.id === A).month.total, 240) })
await test('the customer pauses from their link', async () => {
  const custom = (await houses()).houses.find((x) => x.id === A).token
  await refused(400, `/api/public/house/${custom}/pause`, 'POST', { from: '2027-03-11', to: '2027-03-20' }, { cookie: '' })
  const v = await ok(`/api/public/house/${custom}/pause`, 'POST', { from: '2027-03-12', to: '2027-03-20' }, { cookie: '' })
  assert.equal(v.coming.length, 0)
  token = custom
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('month_bills', {})).content[0].text.includes('2.4')) })
await h.screens([['Houses', 'Add a house'], ['Me⚙', 'home screen'], ['Round', '2 Lane']], { publicPages: ['/?house=' + token] })
await h.done()
