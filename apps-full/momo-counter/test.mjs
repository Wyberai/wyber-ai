import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T18:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let veg, token
const kitchen = () => ok('/api/kitchen')
const order = (qty, status) => { const body = { name: 'N', lines: [{ plate: veg, qty }] }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }
const view = () => ok('/api/public/order/' + token, 'GET', null, out)

await test('the wait grows with the queue', async () => {
  veg = (await ok('/api/public/menu', 'GET', null, out)).plates.find((p) => p.name === 'Veg momo').id
  assert.deepEqual([(await order(4)).wait, (await order(4)).wait, (await order(1)).wait], [9, 18, 27])
  assert.equal((await kitchen()).tickets.length, 3)
})
await test('stock runs out and cancelling returns it', async () => {
  await ok(`/api/plates/${veg}/state`, 'POST', { state: 'popular', stock: 3 })
  await order(4, 409)
  token = (await order(3)).token
  assert.equal((await ok('/api/public/menu', 'GET', null, out)).plates.find((p) => p.id === veg).stage, 'off')
  await ok(`/api/public/order/${token}/cancel`, 'POST', {}, out)
  assert.equal((await kitchen()).plates.find((p) => p.id === veg).stock, 3)
  token = (await order(2)).token
})
await test('paid before it leaves; takings add up', async () => {
  const t = (await kitchen()).tickets.at(-1)
  await ok(`/api/tickets/${t.id}/next`, 'POST', {})
  await refused(409, `/api/public/order/${token}/cancel`, 'POST', {}, out)
  await ok(`/api/tickets/${t.id}/next`, 'POST', {})
  assert.ok((await ok('/api/public/menu', 'GET', null, out)).ready.includes(t.number))
  await refused(409, `/api/tickets/${t.id}/next`, 'POST', {})
  await ok(`/api/tickets/${t.id}/paid`, 'POST', {})
  await ok(`/api/tickets/${t.id}/next`, 'POST', {})
  assert.equal((await kitchen()).takings.total, 1600)
  assert.equal((await view()).state, 'collected')
})
await test('closing stops online orders; numbers restart daily', async () => {
  await ok('/api/settings', 'PATCH', { open: '0' })
  await order(1, 409)
  await ok('/api/settings', 'PATCH', { open: '1' })
  time = new Date('2027-03-02T18:00:00')
  await ok(`/api/plates/${veg}/state`, 'POST', { state: 'hot', stock: '' })
  assert.equal((await order(1)).number, 1)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('menu_now', {})).content[0].text.includes('Veg momo')) })
await h.screens([['Menu and day', 'Taken today'], ['Settings', 'Webhooks'], ['Kitchen', 'Counter order']], { publicPages: ['/?menu', '/?order=' + token] })
await h.done()
