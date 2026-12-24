import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, price } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let rider, other, n, track
const body = { pickup: 'A', dropoff: 'B', contact: 'C', email: 'c@example.test', zones: 1, grams: 1000 }
const post = (what, b) => ok(`/api/runs/${n}/${what}`, 'POST', b ?? {})
const no = (status, what, b) => refused(status, `/api/runs/${n}/${what}`, 'POST', b ?? {})

await test('prices by zone, weight and urgency', async () => {
  const s = { base: '800', perZone: '400', perKg: '100' }
  assert.equal(price({ zones: 1, grams: 500, urgent: 0 }, s), 800)
  assert.equal(price({ zones: 3, grams: 4200, urgent: 1 }, s), 2850)
})
await test('a vehicle has a limit', async () => {
  await ok('/api/riders', 'POST', { name: 'R', vehicle: 'Bike', capacity: 2000 })
  await ok('/api/riders', 'POST', { name: 'S', vehicle: 'Bike', capacity: 2000 })
  ;[rider, other] = (await ok('/api/board')).riders
  n = (await ok('/api/runs', 'POST', body)).number
  await post('assign', { rider: rider.id })
  const heavy = (await ok('/api/runs', 'POST', { ...body, grams: 1500 })).number
  await refused(409, `/api/runs/${heavy}/assign`, 'POST', { rider: rider.id })
  await ok(`/api/runs/${heavy}/assign`, 'POST', { rider: other.id })
})
await test('riders act only on their own runs, with proof', async () => {
  await refused(404, '/api/public/rider/' + other.token, 'POST', { run: n, action: 'collect' }, out)
  await no(409, 'deliver', { received: 'X' })
  await ok('/api/public/rider/' + rider.token, 'POST', { run: n, action: 'collect' }, out)
  await no(409, 'assign', { rider: other.id })
  await ok('/api/public/rider/' + rider.token, 'POST', { run: n, action: 'fail', reason: 'Nobody in' }, out)
  await refused(400, '/api/public/rider/' + rider.token, 'POST', { run: n, action: 'deliver', received: '' }, out)
  await ok('/api/public/rider/' + rider.token, 'POST', { run: n, action: 'deliver', received: 'Jo' }, out)
  assert.equal((await ok('/api/board')).today.onTime, 100)
})
await test('tracking shows the history without contact details', async () => {
  const r = await ok('/api/public/book', 'POST', { ...body, urgent: true }, out)
  track = r.token
  const t = await ok('/api/public/track/' + track, 'GET', null, out)
  assert.equal(t.stage, 'booked'); assert.equal(t.contact, undefined)
  time = new Date('2027-03-01T12:00:00')
  assert.equal((await ok('/api/board')).open.find((j) => j.n === r.number).late, true)
})
await test('a removed rider’s link stops working', async () => {
  await ok(`/api/riders/${rider.id}/remove`, 'POST', {})
  await refused(404, '/api/public/rider/' + rider.token, 'GET', null, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('open_runs', {})).content[0].text.includes(track)) })
await h.screens([['Settings', 'Webhooks'], ['Board', 'Unassigned']], { publicPages: ['/?book', '/?track=' + track, '/?rider=' + other.token] })
await h.done()
