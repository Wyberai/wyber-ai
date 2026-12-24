import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T08:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let s, a, b
const day = async () => (await ok('/api/sailings?date=2027-03-01')).sailings
const book = (names, extra = {}, status) => { const body = { sailing: s, names, children: 0, cars: [], email: 'x@example.test', ...extra }; return status ? refused(status, '/api/public/book', 'POST', body, out) : ok('/api/public/book', 'POST', body, out) }
const stage = (to, status) => (status ? refused(status, `/api/sailings/${s}/stage`, 'POST', { stage: to }) : ok(`/api/sailings/${s}/stage`, 'POST', { stage: to }))

await test('fares come from the sailing and nothing is oversold', async () => {
  await ok('/api/sailings', 'POST', { date: '2027-03-01', time: '12:00', origin: 'A', destination: 'B', seats: 4, lane: 1, adult: 800, child: 400, car: 2000 })
  s = (await day())[0].id
  await book([], {}, 400)
  await book(['K'], { children: 1 }, 400)
  await book(['K'], { cars: ['AA1', 'BB2'] }, 400)
  a = await book(['Ann', 'Kid'], { children: 1, cars: ['ab 1'], total: 1 })
  assert.equal(a.total, 800 + 400 + 2000)
  await book(['C', 'D', 'E'], {}, 409)
  await book(['C'], { cars: ['Z9'] }, 409)
  b = await book(['Bo'])
})
await test('cancelled bookings free the space', async () => {
  const c = await book(['C'])
  await ok(`/api/public/booking/${c.token}/cancel`, 'POST', {}, out)
  assert.equal((await day())[0].freeSeats, 1)
})
await test('check in once; boarding order is fixed; missing people are no shows', async () => {
  await ok('/api/checkin', 'POST', { ref: a.ref.toLowerCase() })
  await refused(409, '/api/checkin', 'POST', { ref: a.ref })
  await stage('under way', 409)
  await stage('boarding'); await stage('under way')
  await refused(409, '/api/checkin', 'POST', { ref: b.ref })
  const m = await ok(`/api/sailings/${s}/manifest`)
  assert.deepEqual(m.bookings.map((x) => x.state).sort(), ['aboard', 'no show'])
})
await test('cancelling a sailing tells the passengers and closes booking', async () => {
  await ok('/api/sailings', 'POST', { date: '2027-03-01', time: '15:00', origin: 'B', destination: 'A', seats: 4, lane: 0, adult: 1, child: 1, car: 1 })
  s = (await day())[1].id
  await book(['F'])
  await ok(`/api/sailings/${s}/cancel`, 'POST', { reason: 'Gale' })
  assert.ok((await ok('/api/outbox')).some((x) => x.subject.startsWith('Cancelled')))
  await book(['G'], {}, 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('sailings', {})).content[0].text.includes(a.token)) })
await h.screens([['Settings', 'Webhooks'], ['Sailings', 'Sailings']], { publicPages: ['/?book', '/?booking=' + a.token] })
await h.done()
