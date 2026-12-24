import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T10:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let knife, token, o
const bench = () => ok('/api/bench')
const find = async () => (await bench()).orders.find((x) => x.id === o.id)
const view = () => ok('/api/public/order/' + token, 'GET', null, out)
const book = (n, status) => { const body = { name: 'N', email: 'n@example.test', address: 'a', blades: Array.from({ length: n }, (_, i) => ({ what: 'k' + i, service: knife })) }; return status ? refused(status, '/api/public/book', 'POST', body, out) : ok('/api/public/book', 'POST', body, out) }

await test('the bench has a limit', async () => {
  knife = (await ok('/api/public/shop', 'GET', null, out)).services.find((s) => s.name === 'Kitchen knife').id
  await ok('/api/settings', 'PATCH', { weekly: '4' })
  token = (await book(3)).token
  await book(2, 409)
  assert.equal((await ok('/api/public/shop', 'GET', null, out)).status, 'busy')
  o = (await bench()).orders[0]
})
await test('missing blades are dropped at check-in', async () => {
  assert.equal((await view()).total, 3 * 900 + 700)
  await ok(`/api/orders/${o.id}/arrive`, 'POST', { blades: o.blades.slice(0, 2).map((b) => b.id) })
  assert.equal((await find()).blades.length, 2)
  assert.equal((await find()).due, '2027-03-04')
  await refused(409, '/api/public/order/' + token, 'POST', { action: 'cancel' }, out)
})
await test('extra work needs a yes', async () => {
  const [a, b] = (await find()).blades
  await ok(`/api/blades/${a.id}/extra`, 'POST', { extra: 'tip', price: 500 })
  await refused(409, `/api/blades/${a.id}/done`, 'POST', {})
  assert.equal((await view()).total, 1800 + 700)
  await ok('/api/public/order/' + token, 'POST', { blade: a.id, answer: 'yes' }, out)
  assert.equal((await view()).total, 2300 + 700)
  await ok(`/api/blades/${a.id}/done`, 'POST', {})
  await refused(409, `/api/orders/${o.id}/post`, 'POST', { counted: 2, tracking: 't' })
  await ok(`/api/blades/${b.id}/done`, 'POST', {})
})
await test('paid and counted before posting', async () => {
  await refused(409, `/api/orders/${o.id}/post`, 'POST', { counted: 2, tracking: 't' })
  await ok(`/api/orders/${o.id}/paid`, 'POST', {})
  await refused(409, `/api/orders/${o.id}/post`, 'POST', { counted: 1, tracking: 't' })
  await ok(`/api/orders/${o.id}/post`, 'POST', { counted: 2, tracking: 'TRK1' })
  assert.equal((await view()).tracking, 'TRK1')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('bench_load', {})).content[0].text.includes('example.test')) })
await h.screens([['Prices', 'Turnaround'], ['Settings', 'Webhooks'], ['Bench', 'SP701']], { publicPages: ['/?shop', '/?order=' + token] })
await h.done()
