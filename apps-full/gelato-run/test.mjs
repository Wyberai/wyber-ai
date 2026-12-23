import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let lemon, area, token
const kitchen = () => ok('/api/kitchen')
const menu = () => ok('/api/public/menu', 'GET', null, out)
const order = (n, extra = {}, status) => { const body = { date: '2027-03-01', hour: 14, area, address: 'a', name: 'N', email: 'n@example.test', phone: '1', tubs: { [lemon]: n }, ...extra }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }
const batches = async () => (await kitchen()).batches.map((b) => b.left)

await test('you can only order what has been churned', async () => {
  const m = await menu()
  lemon = m.flavours.find((f) => f.name === 'Lemon sorbet').id; area = m.areas[0].id
  await order(1, {}, 409)
  await ok('/api/batches', 'POST', { flavour: lemon, tubs: 3 })
  time = new Date('2027-03-05T10:00:00')
  await ok('/api/batches', 'POST', { flavour: lemon, tubs: 20 })
  time = new Date('2027-03-01T10:00:00')
})
await test('the oldest batch goes first and cancelling returns it', async () => {
  const r = await order(5)
  token = r.token
  assert.equal(r.total, 200 + 5 * 700)
  assert.deepEqual(await batches(), [18])
  await ok(`/api/public/order/${token}/cancel`, 'POST', {}, out)
  assert.deepEqual(await batches(), [3, 20])
  token = (await order(2)).token
})
await test('runs have a capacity and close an hour ahead', async () => {
  await ok('/api/settings', 'PATCH', { capacity: '6' })
  await order(5, {}, 409)
  time = new Date('2027-03-01T13:00:00')
  await order(1, {}, 409)
})
await test('loaded then delivered', async () => {
  const o = (await kitchen()).orders[0]
  await refused(409, `/api/orders/${o.id}/move`, 'POST', { to: 'delivered' })
  await ok(`/api/orders/${o.id}/move`, 'POST', { to: 'on the van' })
  await refused(409, `/api/public/order/${token}/cancel`, 'POST', {}, out)
  await ok(`/api/orders/${o.id}/move`, 'POST', { to: 'delivered' })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('van_runs', {})).content[0].text.includes(token)) })
await h.screens([['Freezer', 'Record a churn'], ['Settings', 'Webhooks'], ['Van', 'Van runs']], { publicPages: ['/?menu', '/?order=' + token] })
await h.done()
