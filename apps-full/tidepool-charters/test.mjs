import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-05-01T10:00:00')
process.env.SAMPLE = 'on'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let trip, token, early
const harbour = () => ok('/api/harbour')
const add = (date, departs, status) => { const body = { boat: trip.boat, date, departs, hours: 4, title: 'Test sail', seat: 1000, whole: 8000 }; return status ? refused(status, '/api/trips', 'POST', body) : ok('/api/trips', 'POST', body) }
const book = (tripId, extra, status) => { const body = { trip: tripId, seats: 1, name: 'N', email: 'n@example.test', phone: '1', ...extra }; return status ? refused(status, '/api/public/book', 'POST', body, out) : ok('/api/public/book', 'POST', body, out) }
const view = (t) => ok('/api/public/booking/' + t, 'GET', null, out)
const person = (t, name, age, status, waiver = true) => { const body = { action: 'person', name, age, contact: 'c', waiver }; return status ? refused(status, '/api/public/booking/' + t, 'POST', body, out) : ok('/api/public/booking/' + t, 'POST', body, out) }

await test('licensed numbers and whole boat', async () => {
  await ok('/api/boats', 'POST', { name: 'Testboat', licensed: 4 })
  trip = { boat: (await harbour()).boats.find((b) => b.name === 'Testboat').id }
  await add('2027-05-20', '09:00')
  await add('2027-05-20', '13:00', 409)
  await add('2027-05-03', '09:00')
  const list = (await ok('/api/public/trips', 'GET', null, out)).trips.filter((t) => t.title === 'Test sail')
  early = list[0].id; trip.id = list[1].id
  token = (await book(trip.id, { seats: 3 })).token
  await book(trip.id, { seats: 2 }, 409)
  await book(trip.id, { whole: true }, 409)
  await book(early, { whole: true })
  await book(early, {}, 409)
})
await test('adults first, waiver, one name a seat', async () => {
  await person(token, 'kid', 9, 409)
  await person(token, 'A', 40, 400, false)
  await person(token, 'A', 40)
  await person(token, 'kid', 9)
  await person(token, 'B', 30)
  await person(token, 'C', 30, 409)
})
await test('cancel inside the window keeps the deposit only', async () => {
  const late = (await book(trip.id, {})).token
  const k = (await harbour()).trips.find((t) => t.id === trip.id).bookings.find((x) => x.seats === 1)
  await ok(`/api/bookings/${k.id}/pay`, 'POST', { amount: 1000 })
  time = new Date('2027-05-18T10:00:00')
  await ok('/api/public/booking/' + late, 'POST', { action: 'cancel' }, out)
  assert.equal((await view(late)).refund, 750)
})
await test('balance before boarding; weather refunds everything', async () => {
  const k = (await harbour()).trips.find((t) => t.id === trip.id).bookings[0]
  await ok(`/api/bookings/${k.id}/pay`, 'POST', { amount: 750 })
  time = new Date('2027-05-20T08:00:00')
  await refused(409, `/api/aboard/${k.people[0].id}/board`, 'POST', {})
  await refused(400, `/api/bookings/${k.id}/pay`, 'POST', { amount: 5000 })
  await ok(`/api/bookings/${k.id}/pay`, 'POST', { amount: 2250 })
  await ok(`/api/aboard/${k.people[0].id}/board`, 'POST', {})
  assert.equal((await ok(`/api/trips/${trip.id}/standdown`, 'POST', { why: 'swell' })).told, 1)
  assert.equal((await view(token)).refund, 3000)
  await ok(`/api/bookings/${k.id}/refunded`, 'POST', {})
  await refused(409, `/api/bookings/${k.id}/refunded`, 'POST', {})
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('unnamed_seats', {})).content[0].text.includes('example.test')) })
await h.screens([['Plan trips', 'Licensed for'], ['Settings', 'Webhooks'], ['Harbour', 'Refunds to send']], { publicPages: ['/?sail', '/?booking=' + token] })
await h.done()
