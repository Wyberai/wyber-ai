import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T23:30:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let G, R, sam
const bar = () => ok('/api/bar')
const count = (iid, tenths) => ok(`/api/items/${iid}/count`, 'POST', { tenths })

await test('bottles with par levels', async () => {
  await ok('/api/items', 'POST', { name: 'Gin', shelf: 'Rail', supplier: 'A', par: 4, cost: 1000 })
  await ok('/api/items', 'POST', { name: 'Rum', shelf: 'Rail', supplier: 'B', par: 2, cost: 2000 })
  sam = await h.staff()
  await refused(403, '/api/items', 'POST', { name: 'x', shelf: 'y', par: 1 }, { cookie: sam })
  ;[G, R] = (await bar()).items.map((i) => i.id)
})
await test('a close needs every bottle counted', async () => {
  await count(G, 35)
  await refused(409, '/api/close', 'POST', {})
  await count(R, 5)
  const d = await bar()
  assert.deepEqual(d.items.map((i) => [i.stage, i.order]), [['counted', 1], ['low', 2]])
  assert.deepEqual(d.order.map((o) => [o.supplier, o.total]), [['A', 1000], ['B', 4000]])
  await ok('/api/close', 'POST', {})
  time = new Date('2027-03-11T02:00:00')
  await refused(409, '/api/close', 'POST', {})
})
await test('usage is last count plus deliveries less this count', async () => {
  time = new Date('2027-03-11T23:00:00')
  assert.equal((await bar()).items[0].stage, 'to count')
  await ok(`/api/items/${G}/delivery`, 'POST', { bottles: 2 }, { cookie: sam })
  await count(G, 40)
  await count(R, 8)
  await ok('/api/close', 'POST', {})
  const c = (await bar()).closes[0]
  assert.deepEqual([c.lines.map((l) => l.used), c.used_cost], [[15, -3], 1500])
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('recent_usage', {})).content[0].text.includes('15')) })
await h.screens([['Order', 'Copy order'], ['Nights', 'more than expected'], ['Bottles', 'Add a bottle'], ['Me⚙', 'home screen'], ['Count', 'Gin']])
await h.done()
