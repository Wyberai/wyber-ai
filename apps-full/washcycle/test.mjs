import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let clock = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
let n, shirts
const take = (items, extra) => ok('/api/orders', 'POST', { name: 'Ann', phone: '555', items, ...extra })
const post = (what, body) => ok(`/api/orders/${n}/${what}`, 'POST', body ?? {})

await test('price by the kilo and the item, express surcharge', async () => {
  const r = await take([{ id: 'wash', qty: 10 }, { id: 'shirt', qty: 2 }])
  n = r.number
  assert.equal(r.total, 5200); assert.equal(r.readyBy, '2027-03-03')
  const x = await take([{ id: 'shirt', qty: 2 }], { express: true })
  shirts = x.number
  assert.equal(x.total, 1050); assert.equal(x.readyBy, '2027-03-01')
  await refused(400, '/api/orders', 'POST', { name: 'A', phone: '1', items: [] })
})
await test('machines: capacity, one at a time, cycle time', async () => {
  await refused(409, '/api/machines/w1/load', 'POST', { order: n })
  await refused(409, '/api/machines/d1/load', 'POST', { order: n })
  await ok('/api/machines/w3/load', 'POST', { order: n })
  const o = (await take([{ id: 'wash', qty: 2 }])).number
  await refused(409, '/api/machines/w3/load', 'POST', { order: o })
  await refused(409, '/api/machines/w3/unload', 'POST', {})
  await refused(409, '/api/machines/d1/load', 'POST', { order: n })
  clock = new Date('2027-03-01T10:00:00')
  await ok('/api/machines/w3/unload', 'POST', {})
  await ok('/api/machines/d1/load', 'POST', { order: n })
  await refused(409, `/api/orders/${n}/ready`, 'POST', { shelf: 'A' })
  clock = new Date('2027-03-01T11:00:00')
  await ok('/api/machines/d1/unload', 'POST', {})
})
await test('no hand-over before ready and paid', async () => {
  await refused(409, `/api/orders/${n}/collect`, 'POST', {})
  await post('ready', { shelf: 'A3' })
  await refused(409, `/api/orders/${n}/collect`, 'POST', {})
  await post('pay', { method: 'cash' })
  await refused(409, `/api/orders/${n}/pay`, 'POST', { method: 'card' })
  await post('collect')
})
await test('item-only work skips the machines', async () => { await ok(`/api/orders/${shirts}/ready`, 'POST', { shelf: 'B1' }) })
await test('till is for the owner', async () => {
  assert.equal((await ok('/api/till')).days[0].cash, 5200)
  const as = { cookie: await h.staff() }
  await refused(403, '/api/till', 'GET', null, as)
  assert.equal((await ok('/api/find?q=Ann', 'GET', null, as)).length, 3)
})
let token
await test('customer page', async () => { token = (await ok('/api/orders/' + shirts)).token; const p = await ok('/api/public/order/' + token, 'GET', null, { cookie: '' }); assert.equal(p.stage, 'ready'); assert.ok(!('phone' in p)) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('open_orders', {})).content[0].text.includes('555')) })
await h.screens([['Till', 'Still to be paid'], ['Settings', 'Price list'], ['Tickets', 'Washer 1']], { publicPages: ['/?order=' + token] })
await h.done()
