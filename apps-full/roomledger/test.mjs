import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let clock = new Date('2027-03-01T14:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const book = async (guest, arrive, depart, room = '101') => (await ok('/api/stays', 'POST', { guest, room, arrive, depart })).id
const act = (sid, action) => ok(`/api/stays/${sid}/act`, 'POST', { action })
const house = (n, to, opts) => ok(`/api/rooms/${n}/house`, 'POST', { to }, opts)
let a, b

await test('stays cannot collide; departure day is free', async () => {
  a = await book('A', '2027-03-01', '2027-03-04')
  await refused(409, '/api/stays', 'POST', { guest: 'X', room: '101', arrive: '2027-03-03', depart: '2027-03-05' })
  b = await book('B', '2027-03-04', '2027-03-05')
  await refused(400, '/api/stays', 'POST', { guest: 'X', room: '102', arrive: '2027-03-03', depart: '2027-03-03' })
})
await test('early departure bills nights stayed and dirties the room', async () => {
  await act(a, 'checkin')
  await ok(`/api/stays/${a}/extras`, 'POST', { what: 'Breakfast', amount: 1500 })
  clock = new Date('2027-03-03T10:00:00')
  const bill = await act(a, 'checkout')
  assert.equal(bill.nights, 2); assert.equal(bill.total, 26500)
  assert.equal((await ok('/api/board')).find((r) => r.number === '101').status, 'dirty')
})
await test('check in only to an inspected room, inspected by a supervisor', async () => {
  clock = new Date('2027-03-04T13:00:00')
  await refused(409, `/api/stays/${b}/act`, 'POST', { action: 'checkin' })
  await refused(409, '/api/rooms/101/house', 'POST', { to: 'inspected' })
  await house('101', 'cleaning', as); await house('101', 'clean', as)
  await refused(403, '/api/rooms/101/house', 'POST', { to: 'inspected' }, as)
  await house('101', 'inspected')
  await act(b, 'checkin')
})
await test('an overstaying guest keeps the room', async () => {
  clock = new Date('2027-03-06T09:00:00')
  await refused(409, '/api/stays', 'POST', { guest: 'X', room: '101', arrive: '2027-03-06', depart: '2027-03-07' })
})
await test('faulty rooms cannot be sold', async () => {
  await ok('/api/rooms/102/fault', 'POST', { fault: 'Leak' }, as)
  await refused(409, '/api/stays', 'POST', { guest: 'X', room: '102', arrive: '2027-03-06', depart: '2027-03-07' })
  await refused(403, '/api/figures', 'GET', null, as)
  assert.equal((await ok('/api/figures')).length, 14)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('room_board', {})).isError) })
clock = new Date()
await h.screens([['Bookings', 'No bookings'.slice(0, 0) + 'Guest'], ['Occupancy', 'Tonight'], ['Settings', 'Add a room'], ['Room rack', 'Floor 2']])
await h.done()
