import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, price, minNights } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let C, D, token, sam
const out = { cookie: '' }
const hold = (cabin, arrive, leave, extra = {}) => ok('/api/public/stays', 'POST', { cabin, arrive, leave, guests: 2, name: 'Ro', email: 'ro@example.test', ...extra }, out)
const bookings = () => ok('/api/bookings')

await test('weekend, summer and dog pricing', async () => {
  assert.equal(price(10000, '2027-03-11', '2027-03-13', 0), 22000)
  assert.equal(price(10000, '2027-07-12', '2027-07-14', 1), 27500)
  assert.deepEqual([minNights('2027-07-01'), minNights('2027-03-01')], [4, 2])
})
await test('no night sold twice; changeover days share', async () => {
  const d = await ok('/api/public/cabins', 'GET', null, out)
  C = d.cabins[0].id; D = d.cabins[1].id
  assert.equal(d.cabins[0].key_code, undefined)
  token = (await hold(C, '2027-03-12', '2027-03-15')).token
  await refused(409, '/api/public/stays', 'POST', { cabin: C, arrive: '2027-03-14', leave: '2027-03-17', guests: 2, name: 'x', email: 'x@example.test' }, out)
  await hold(C, '2027-03-15', '2027-03-18')
  await refused(400, '/api/public/stays', 'POST', { cabin: C, arrive: '2027-07-05', leave: '2027-07-07', guests: 2, name: 'x', email: 'x@example.test' }, out)
  await refused(400, '/api/public/stays', 'POST', { cabin: C, arrive: '2027-04-05', leave: '2027-04-08', guests: 2, dog: true, name: 'x', email: 'x@example.test' }, out)
  await refused(400, '/api/public/stays', 'POST', { cabin: D, arrive: '2027-04-05', leave: '2027-04-08', guests: 9, name: 'x', email: 'x@example.test' }, out)
})
await test('holds lapse; confirmed stays keep the key until the day before', async () => {
  sam = await h.staff()
  const s = (await bookings()).stays[0]
  await ok(`/api/stays/${s.id}`, 'POST', { what: 'confirm' }, { cookie: sam })
  let v = await ok('/api/public/stay/' + token, 'GET', null, out)
  assert.deepEqual([v.state, v.key, !!v.directions], ['booked', null, true])
  time = new Date('2027-03-11T09:00:00')
  v = await ok('/api/public/stay/' + token, 'GET', null, out)
  assert.ok(/^\d{4}$/.test(v.key))
  time = new Date('2027-03-15T09:00:00')
  const b = await bookings()
  assert.equal(b.stays.length, 0 + b.stays.filter((x) => x.state === 'booked').length)
  assert.deepEqual([b.rounds[0].sameDay, b.rounds[0].done], [false, null])
  await ok('/api/turnovers', 'POST', { cabin: C, date: '2027-03-15' }, { cookie: sam })
  assert.equal((await bookings()).rounds[0].done, 'Sam Staff')
  await hold(C, '2027-03-20', '2027-03-23')
})
await test('blocking and MCP', async () => {
  await ok('/api/block', 'POST', { cabin: D, arrive: '2027-05-01', leave: '2027-05-05', why: 'Stove' })
  await refused(409, '/api/block', 'POST', { cabin: D, arrive: '2027-05-02', leave: '2027-05-03' })
  await refused(403, `/api/cabins/${D}`, 'POST', { nightly: 100, note: 'x', key_code: '1' }, { cookie: sam })
  const mcp = await h.mcp()
  const t = (await mcp('cabin_availability', { arrive: '2027-05-02', leave: '2027-05-04' })).content[0].text
  assert.ok(t.includes('The Heron') && !t.includes('The Larch'))
})
await h.screens([['Calendar', 'Block out nights'], ['Changeover', 'Changeover'], ['Cabins', 'Key box code'], ['Admin', 'API keys'], ['Stays', 'Stays']], { start: '/?admin', publicPages: ['/?stay=' + token] })
await h.done()
