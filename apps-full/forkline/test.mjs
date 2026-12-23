import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T12:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
const menu = (q = '') => ok('/api/public/menu' + q, 'GET', null, out)
let ragu, roll, first
const order = (items, slot = 750, status) => { const body = { name: 'N', email: 'n@example.test', slot, items }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }

await test('pickup times allow for cooking', async () => {
  const m = await menu('?prep=20')
  ragu = m.menu.find((d) => d.name === 'Mushroom ragu'); roll = m.menu.find((d) => d.name === 'Crisp fish roll')
  assert.equal(m.slots[0].time, '12:20')
  await order([{ dish: ragu.id, qty: 1 }], 730, 409)
})
await test('a slot only takes what the kitchen can cook', async () => {
  first = await order([{ dish: roll.id, qty: 6 }])
  await order([{ dish: roll.id, qty: 3 }], 750, 409)
  await order([{ dish: roll.id, qty: 2 }])
  await order([{ dish: roll.id, qty: 9 }], 800, 400)
  assert.equal((await menu('?count=1')).slots.find((s) => s.time === '12:30').fits, false)
})
await test('portions run out and come back on cancel', async () => {
  await order([{ dish: ragu.id, qty: 8 }], 800)
  await order([{ dish: ragu.id, qty: 5 }], 820, 409)
  const t = await order([{ dish: ragu.id, qty: 4 }], 820)
  assert.equal((await menu()).menu.find((d) => d.id === ragu.id).stage, 'sold out')
  await ok(`/api/public/order/${t.token}/cancel`, 'POST', {}, out)
  assert.equal((await menu()).menu.find((d) => d.id === ragu.id).left, 4)
})
await test('the board moves in order and cooking cannot be cancelled', async () => {
  const o = (await ok('/api/kitchen')).orders[0]
  await ok(`/api/orders/${o.id}/advance`, 'POST', {})
  await refused(409, `/api/public/order/${first.token}/cancel`, 'POST', {}, out)
  await ok(`/api/orders/${o.id}/advance`, 'POST', {}); await ok(`/api/orders/${o.id}/advance`, 'POST', {})
  await refused(409, `/api/orders/${o.id}/advance`, 'POST', {})
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('kitchen_today', {})).content[0].text.includes('example.test')) })
await h.screens([['Menu', 'Mushroom ragu'], ['Today', 'Dishes sold'], ['Settings', 'Webhooks'], ['Kitchen', 'received']], { publicPages: ['/?shop', '/?order=' + first.token] })
await h.done()
