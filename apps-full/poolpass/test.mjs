import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T06:00:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let lane, splash, a
const list = (d = '2027-03-02') => ok('/api/public/sessions?date=' + d, 'GET', null, out)
const join = async (n) => (await ok('/api/public/register', 'POST', { name: n, email: n + '@example.test' }, out)).token
const view = (t) => ok('/api/public/me/' + t, 'GET', null, out)
const book = (t, session, extra = {}, status) => { const body = { action: 'book', session, date: '2027-03-02', adults: 1, children: 0, ...extra }; return status ? refused(status, '/api/public/me/' + t, 'POST', body, out) : ok('/api/public/me/' + t, 'POST', body, out) }

await test('adult ratio and lanes', async () => {
  const d = await list()
  lane = d.sessions[0].id; splash = d.sessions[1].id
  a = await join('a')
  await book(a, splash, { children: 3 }, 409)
  await book(a, lane, { adults: 6 }, 400)
  await book(a, lane, { adults: 4, lane: 2 })
  await book(a, lane, {}, 409)
  const b = await join('b')
  await book(b, lane, { adults: 2, lane: 2 }, 409)
  await book(b, lane, { adults: 2 })
  assert.notEqual((await view(b)).bookings[0].lane, 2)
})
await test('pass punches pay and come back', async () => {
  await ok('/api/passes', 'POST', { email: 'a@example.test' })
  await book(a, splash, { children: 2, usePass: true })
  let v = await view(a)
  assert.equal(v.visits, 7)
  assert.equal(v.bookings.find((x) => x.kind === 'Family splash').price, 0)
  assert.equal((await ok('/api/calloff', 'POST', { session: splash, date: '2027-03-02', why: 'pump' })).told, 1)
  v = await view(a)
  assert.equal(v.visits, 10)
  await book(a, splash, {}, 409)
})
await test('late cancels hold the place; check in on the day', async () => {
  const id_ = (await view(a)).bookings[0].id
  time = new Date('2027-03-02T05:30:00')
  await refused(409, '/api/public/me/' + a, 'POST', { action: 'cancel', booking: id_ }, out)
  await ok(`/api/bookings/${id_}/in`, 'POST', {})
  await refused(409, `/api/bookings/${id_}/in`, 'POST', {})
  time = new Date('2027-03-02T08:00:00')
  assert.ok(!(await list()).sessions.some((s) => s.id === lane))
  await refused(409, '/api/timetable', 'POST', { weekday: 2, starts: '07:30', minutes: 60, kind: 'Family splash', capacity: 10, adult: 1, child: 1 })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('today_heads', {})).content[0].text.includes('example.test')) })
await h.screens([['Timetable', 'Swimmers'], ['Settings', 'Webhooks'], ['Poolside', 'Family splash']], { publicPages: ['/?swim', '/?me=' + a] })
await h.done()
