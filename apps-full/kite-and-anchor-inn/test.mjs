import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, nightRate, nightsBetween } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, rooms, S
const out = { cookie: '' }
const free = (q) => ok('/api/public/free?' + new URLSearchParams(q), 'GET', null, out)
const q = { arrive: '2027-03-12', leave: '2027-03-14', guests: '2' }
const ask = (room, extra) => ({ ...q, room, name: 'N', phone: '1', email: 'n@example.test', ...extra })
const desk = () => ok('/api/desk')
const act = (what) => ok(`/api/stays/${S}`, 'POST', { what }, { cookie: sam })
const no = (what) => refused(409, `/api/stays/${S}`, 'POST', { what })

await test('nights and the winter midweek rate', async () => {
  assert.equal(nightsBetween('2027-02-27', '2027-03-02').length, 3)
  assert.deepEqual([nightRate(10000, '2027-01-12'), nightRate(10000, '2027-01-15'), nightRate(10000, '2027-03-09')], [8000, 10000, 10000])
})
await test('only rooms that fit are offered', async () => {
  rooms = await free(q)
  assert.equal(rooms.length, 5)
  assert.equal((await free({ ...q, dog: '1' })).length, 2)
  assert.equal((await free({ ...q, guests: '4' })).length, 1)
  assert.equal((await free({ ...q, dog: '1' }))[0].total, 24000)
})
await test('one stay per room per night', async () => {
  const r = rooms[0].id
  token = (await ok('/api/public/stays', 'POST', ask(r), out)).token
  await refused(409, '/api/public/stays', 'POST', ask(r), out)
  await ok('/api/public/stays', 'POST', ask(r, { arrive: '2027-03-14', leave: '2027-03-15' }), out)
})
await test('confirm, check in, pay, check out, clean', async () => {
  sam = await h.staff()
  S = (await desk()).stays[0].id
  await no('in')
  await act('confirm')
  await ok('/api/public/stay/' + token, 'POST', { what: 'breakfast', breakfast: 'No eggs' }, out)
  time = new Date('2027-03-12T15:00:00')
  await refused(409, '/api/public/stay/' + token, 'POST', { what: 'cancel' }, out)
  await act('in')
  await no('out')
  await act('paid')
  time = new Date('2027-03-13T08:00:00')
  assert.equal((await desk()).breakfasts[0].breakfast, 'No eggs')
  await act('out')
  const room = (await desk()).chart.find((r) => !r.clean)
  assert.ok(room)
  await ok(`/api/rooms/${room.id}`, 'POST', { what: 'clean' }, { cookie: sam })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('free_rooms', { arrive: '2027-04-01', leave: '2027-04-02' })).content[0].text; assert.ok(t.includes('Attic suite') && !t.includes('@')) })
await h.screens([['Rooms', 'Attic suite'], ['Breakfast', 'covers in all'], ['Admin', 'API keys'], ['Desk', 'N']], { start: '/?admin', publicPages: ['/?stay=' + token] })
await h.done()
