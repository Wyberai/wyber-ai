import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T07:00:00') })
const { test, ok, refused } = h
await h.owner()
let M, code, sam
const out = { cookie: '' }
const trolley = () => ok('/api/trolley')
const items = (i, qty) => [{ id: M[i].id, qty }]

await test('load the trolley', async () => {
  M = (await trolley()).menu
  await refused(409, '/api/orders', 'POST', { seat: 'A 1', items: items(0, 1) })
  await refused(400, '/api/trips', 'POST', { service: 'x', loads: {} })
  await ok('/api/trips', 'POST', { service: '07:12', loads: { [M[0].id]: 3, [M[1].id]: 5 } })
  code = (await trolley()).trip.code
})
await test('passengers order by the trip code, never past empty', async () => {
  const r = await ok('/api/public/menu/' + code, 'POST', { seat: 'B 2', items: items(0, 2) }, out)
  await refused(409, '/api/public/menu/' + code, 'POST', { seat: 'B 3', items: items(0, 2) }, out)
  await refused(404, '/api/public/menu/nope', 'GET', null, out)
  assert.equal((await ok('/api/public/order/' + r.token, 'GET', null, out)).state, 'ordered')
  const menu = await ok('/api/public/menu/' + code, 'GET', null, out)
  assert.deepEqual([menu.items[0].available, 'left' in menu.items[0]], [true, false])
})
await test('making, served, cancelled', async () => {
  sam = await h.staff()
  await ok('/api/orders', 'POST', { seat: 'C 1', items: items(1, 2), ref: 'q' }, { cookie: sam })
  await ok('/api/orders', 'POST', { seat: 'C 1', items: items(1, 2), ref: 'q' }, { cookie: sam })
  let t = (await trolley()).trip
  assert.equal(t.orders.length, 2)
  const [mine, theirs] = t.orders
  await ok(`/api/orders/${mine.id}`, 'POST', { cancel: true })
  await ok(`/api/orders/${theirs.id}`, 'POST', {})
  await refused(400, `/api/orders/${theirs.id}`, 'POST', {})
  await ok(`/api/orders/${theirs.id}`, 'POST', { paid: 'cash' })
  await refused(409, `/api/orders/${theirs.id}`, 'POST', { cancel: true })
  t = (await trolley()).trip
  assert.deepEqual([t.stock[0].left, t.stock[1].left, t.takings.cash], [1, 5, 440])
})
await test('the trolley is reconciled', async () => {
  await refused(400, '/api/trips/close', 'POST', { counts: {}, cash: 440 })
  await ok('/api/trips/close', 'POST', { counts: { [M[0].id]: 0, [M[1].id]: 5 }, cash: 400 })
  const p = (await trolley()).past[0]
  assert.deepEqual([p.difference, p.missing], [-40, [{ name: 'Tea', short: 1 }]])
  await refused(404, '/api/public/menu/' + code, 'GET', null, out)
  await refused(403, '/api/menu', 'POST', { name: 'x', price: 1 }, { cookie: sam })
})
await ok('/api/trips', 'POST', { service: 'Return', loads: { [M[0].id]: 6 } })
const t = (await trolley()).trip
await ok('/api/orders', 'POST', { seat: 'E 5', items: items(0, 1) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('trolley_status', {})).content[0].text.includes('E 5')) })
await h.screens([['Trolley', 'Out now'], ['Me⚙', 'home screen'], ['Orders', 'Seat E 5']], { publicPages: ['/?menu=' + t.code] })
await h.done()
