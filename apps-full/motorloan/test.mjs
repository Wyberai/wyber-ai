import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T08:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let car, a, b
const fleet = () => ok('/api/fleet')
const view = (t) => ok('/api/public/me/' + t, 'GET', null, out)
const act = (t, body, status) => (status ? refused(status, '/api/public/me/' + t, 'POST', body, out) : ok('/api/public/me/' + t, 'POST', body, out))
const book = (t, starts, hours, status) => act(t, { action: 'book', car, starts, hours }, status)
const join = async (n) => (await ok('/api/public/join', 'POST', { name: n, email: n + '@example.test', licence: 'L', licence_until: '2028-01-01' }, out)).token

await test('nobody drives before their licence is checked', async () => {
  await ok('/api/cars', 'POST', { reg: 'ab1', name: 'Car', bay: 'B', power: 'electric', hour: 1000, per_mile: 20, odometer: 500 })
  car = (await fleet()).cars[0].id
  ;[a, b] = [await join('ann'), await join('bob')]
  await book(a, '2027-03-01T09:00', 2, 403)
  for (const m of (await fleet()).members) await ok(`/api/members/${m.id}/state`, 'POST', { state: 'approved' })
})
await test('bookings cannot overlap', async () => {
  await book(a, '2027-03-01T09:00', 2)
  await book(b, '2027-03-01T10:00', 1, 409)
  await book(b, '2027-03-01T11:00', 2)
})
await test('late, far and empty are charged', async () => {
  const trip = (await view(a)).trips[0].id
  time = new Date('2027-03-01T09:05:00')
  await act(a, { action: 'pickup', trip, miles: 400, level: 80 }, 400)
  await act(a, { action: 'pickup', trip, miles: 500, level: 80 })
  time = new Date('2027-03-01T12:30:00')
  await act(b, { action: 'pickup', trip: (await view(b)).trips[0].id, miles: 500, level: 80 }, 409)
  const t = (await act(a, { action: 'return', trip, miles: 530, level: 10, damage: 'Scratch' })).trips[0]
  assert.deepEqual([t.time_fee, t.mile_fee, t.late_fee, t.fuel_fee, t.total], [2000, 600, 5000, 2000, 9600])
  assert.equal((await fleet()).cars[0].stage, 'charging')
  assert.equal((await fleet()).damage[0].member, 'ann')
})
await test('taking a car off the road cancels and tells drivers', async () => {
  await ok(`/api/cars/${car}/state`, 'POST', { state: 'off the road' })
  assert.equal((await view(b)).trips[0].state, 'cancelled')
  assert.ok(!JSON.stringify(await ok('/api/public/cars', 'GET', null, out)).includes('example.test'))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('fleet_now', {})).content[0].text.includes('example.test')) })
await h.screens([['Drivers', 'bob'], ['Settings', 'Webhooks'], ['Fleet', 'Damage']], { publicPages: ['/?cars', '/?me=' + a] })
await h.done()
