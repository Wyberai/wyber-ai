import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T06:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let A, B, R, S
const out = { cookie: '' }
const act = (token, body) => ok('/api/public/member/' + token, 'POST', body, out)
const nope = (status, token, body) => refused(status, '/api/public/member/' + token, 'POST', body, out)

await test('join and book; one each per hour, two a day', async () => {
  A = (await ok('/api/public/join', 'POST', { name: 'Ann' }, out)).token
  B = (await ok('/api/public/join', 'POST', { name: 'Bea' }, out)).token
  const d = await ok('/api/floor')
  ;[R, S] = [d.stations[1].id, d.stations[2].id]
  await act(A, { what: 'book', station: R, hour: 7 })
  await nope(409, B, { what: 'book', station: R, hour: 7 })
  await nope(409, A, { what: 'book', station: S, hour: 7 })
  await act(A, { what: 'book', station: R, hour: 8 })
  await nope(409, A, { what: 'book', station: R, hour: 9 })
  await nope(400, B, { what: 'book', station: R, hour: 23 })
  await nope(400, B, { what: 'book', station: R, hour: 7, date: '2027-03-30' })
})
await test('members see only their own', async () => {
  const v = await ok('/api/public/member/' + B, 'GET', null, out)
  const x = v.stations[1].slots.find((s) => s.hour === 7)
  assert.deepEqual([x.stage, x.id, x.name, JSON.stringify(v).includes('Ann')], ['held', null, null, false])
  const mine = (await ok('/api/public/member/' + A, 'GET', null, out)).mine[0].id
  await nope(404, B, { what: 'cancel', slot: mine })
  await nope(409, A, { what: 'in', slot: mine })
})
await test('check in, or lose the slot', async () => {
  const mine = (await ok('/api/public/member/' + A, 'GET', null, out)).mine
  time = new Date('2027-03-10T06:55:00')
  await act(A, { what: 'in', slot: mine[0].id })
  time = new Date('2027-03-10T08:16:00')
  const d = await ok('/api/floor')
  assert.equal(d.members.find((m) => m.name === 'Ann').missed, 1)
  assert.equal(d.stations[1].slots.find((s) => s.hour === 8).stage, 'free')
})
await test('out of use clears bookings', async () => {
  await act(B, { what: 'book', station: S, hour: 12 })
  await ok(`/api/stations/${S}/closed`, 'POST', { why: 'Bent bar' })
  assert.equal((await ok('/api/public/member/' + B, 'GET', null, out)).mine.length, 0)
  await nope(409, B, { what: 'book', station: S, hour: 13 })
  const mcp = await h.mcp()
  assert.ok((await mcp('free_racks', {})).content[0].text.includes('Bent bar'))
})
await h.screens([['Kit', 'Add a station'], ['Me⚙', 'home screen'], ['Floor', 'Rack 1']], { publicPages: ['/?join', '/?m=' + A] })
await h.done()
