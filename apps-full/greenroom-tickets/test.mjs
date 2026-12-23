import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let A, B, token
const add = (date) => ok('/api/shows', 'POST', { title: 'Play', about: 'a', date, time: '19:30', rows: 3, per_row: 6, front_rows: 1, front: 2000, rear: 1000 })
const reserve = (extra, status) => { const body = { show: A, name: 'N', email: 'n@example.test', ...extra }; return status ? refused(status, '/api/public/reserve', 'POST', body, out) : ok('/api/public/reserve', 'POST', body, out) }
const view = (t) => ok('/api/public/order/' + t, 'GET', null, out)
const box = (s = A) => ok('/api/box?show=' + s)

await test('best seats together and central, front first', async () => {
  await add('2027-03-10'); await add('2027-03-11')
  ;[A, B] = (await ok('/api/public/shows', 'GET', null, out)).shows.map((s) => s.id)
  const r = await reserve({ count: 2, concessions: 1 })
  token = r.token
  assert.deepEqual([r.seats, r.total], [['A3', 'A4'], 1400 + 2000])
  assert.deepEqual((await reserve({ count: 3 })).seats, ['B2', 'B3', 'B4'])
  await reserve({ seats: ['A3'] }, 409)
  await reserve({ seats: ['Z1'] }, 400)
  assert.deepEqual((await reserve({ seats: ['a1', 'c6'] })).seats, ['A1', 'C6'])
})
await test('unpaid holds lapse; paid ones stay', async () => {
  const o = (await box()).current.orders[0]
  await ok(`/api/orders/${o.id}/pay`, 'POST', {})
  time = new Date('2027-03-04T10:00:00')
  const c = (await box()).current
  assert.deepEqual(c.taken.map((t) => t.seat).sort(), ['A3', 'A4'])
})
await test('exchange a paid booking to another night', async () => {
  await ok('/api/public/order/' + token, 'POST', { action: 'exchange', show: B }, out)
  const v = await view(token)
  assert.deepEqual([v.date, v.state, v.total], ['2027-03-11', 'paid', 3400])
  await refused(409, '/api/public/order/' + token, 'POST', { action: 'release' }, out)
  assert.equal((await box()).current.taken.length, 0)
})
await test('door admits once, on the night, when paid', async () => {
  await refused(409, '/api/admit', 'POST', { ref: (await view(token)).ref })
  time = new Date('2027-03-11T19:00:00')
  const unpaid = await reserve({ show: B, count: 1 })
  assert.equal((await ok('/api/admit', 'POST', { ref: (await view(token)).ref.toLowerCase() })).admitted, 2)
  await refused(409, '/api/admit', 'POST', { ref: (await view(token)).ref })
  await refused(409, '/api/admit', 'POST', { ref: unpaid.ref })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('house_count', {})).content[0].text.includes('2027-03-11')) })
await h.screens([['Performances', 'Seats left'], ['Settings', 'Webhooks'], ['Box office', 'Booking reference']], { publicPages: ['/?shows', '/?order=' + token] })
await h.done()
