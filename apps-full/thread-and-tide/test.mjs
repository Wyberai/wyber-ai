import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let shirt, jumper, dress, first
const studio = () => ok('/api/studio')
const g = async (gid) => (await studio()).garments.find((x) => x.id === gid)
const order = (garment, size, status) => { const body = { garment, size, name: 'N', email: 'n@example.test', address: 'a' }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }
const mine = (t, body, status) => (status ? refused(status, '/api/public/order/' + t, 'POST', body, out) : ok('/api/public/order/' + t, 'POST', body, out))

await test('a size sells only what there is', async () => {
  for (const [name, mode, extra] of [['S1', 'stock'], ['J1', 'final'], ['D1', 'preorder', { minimum: 3, closes: '2027-03-20' }]]) await ok('/api/garments', 'POST', { name, mode, price: 5000, fabric: 'f', care: 'c', ...extra })
  const all = (await studio()).garments
  ;[shirt, jumper, dress] = ['S1', 'J1', 'D1'].map((n) => all.find((x) => x.name === n).id)
  await ok(`/api/garments/${shirt}/made`, 'POST', { M: 1 })
  await ok(`/api/garments/${jumper}/made`, 'POST', { M: 2 })
  first = await order(shirt, 'M')
  await order(shirt, 'M', 409)
})
await test('a run needs its minimum', async () => {
  const a = await order(dress, 'S'); await order(dress, 'M')
  await refused(409, `/api/garments/${dress}/decide`, 'POST', { go: true })
  await mine(a.token, { action: 'cancel' })
  await order(dress, 'S'); await order(dress, 'M')
  assert.equal((await ok(`/api/garments/${dress}/decide`, 'POST', { go: true })).orders, 3)
  await ok(`/api/garments/${dress}/made`, 'POST', { S: 2, M: 2 })
  const d = await g(dress)
  assert.equal((await studio()).orders.filter((o) => o.garment === dress && o.state === 'to send').length, 3)
  assert.equal(d.total, 1)
})
await test('returns inside the window, not on final runs', async () => {
  const j = await order(jumper, 'M')
  const send = async (ref) => ok(`/api/orders/${(await studio()).orders.find((o) => o.ref === ref).id}/send`, 'POST', {})
  await send(first.ref); await send(j.ref)
  await mine(j.token, { action: 'return', reason: 'too big' }, 409)
  await mine(first.token, { action: 'return', reason: 'too small' })
  const o = (await studio()).orders.find((x) => x.ref === first.ref)
  await ok(`/api/orders/${o.id}/received`, 'POST', { restock: true })
  assert.equal((await g(shirt)).total, 1)
  assert.equal((await studio()).fit.find((f) => f.name === 'S1').back, 1)
})
await test('a late return is refused', async () => {
  const t = await order(shirt, 'M')
  await ok(`/api/orders/${(await studio()).orders.find((o) => o.ref === t.ref).id}/send`, 'POST', {})
  time = new Date('2027-04-01T09:00:00')
  await mine(t.token, { action: 'return', reason: 'x' }, 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('stock_and_runs', {})).content[0].text.includes(first.token)) })
await h.screens([['Rail', 'Returns by size'], ['Settings', 'Webhooks'], ['Orders', 'Shop page']], { publicPages: ['/?shop', '/?order=' + first.token] })
await h.done()
