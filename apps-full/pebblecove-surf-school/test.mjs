import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, B, token, T
const out = { cookie: '' }
const bay = () => ok('/api/public/bay', 'GET', null, out)
const L = (name) => B.lessons.find((l) => l.name === name).id
const people = (n, extra) => Array.from({ length: n }, (_, i) => ({ name: 's' + i, age: 20, size: 'M', ...extra }))
const body = (lesson, surfers, extra) => ({ tide: T, lesson: L(lesson), surfers, name: 'N', phone: '1', email: 'n@example.test', swim: true, ...extra })
const mine = () => ok('/api/public/booking/' + token, 'GET', null, out)

await test('no sessions until a tide is set', async () => {
  sam = await h.staff()
  assert.equal((await bay()).tides.length, 0)
  await ok('/api/tides', 'POST', { date: '2027-03-15', time: '09:30', coaches: 2 }, { cookie: sam })
  await refused(409, '/api/tides', 'POST', { date: '2027-03-15', time: '09:30', coaches: 2 })
  B = await bay()
  T = B.tides[0].id
  assert.equal(B.tides[0].room[L('Taster lesson')], 16)
})
await test('coaches limit how many are in the water', async () => {
  await refused(400, '/api/public/bookings', 'POST', body('Taster lesson', people(1), { swim: false }), out)
  await refused(409, '/api/public/bookings', 'POST', body('Winter sessions', people(1, { age: 10 })), out)
  token = (await ok('/api/public/bookings', 'POST', body('Private coaching', people(1)), out)).token
  B = await bay()
  assert.deepEqual([B.tides[0].room[L('Taster lesson')], B.tides[0].room[L('Kids club')]], [8, 6])
  await ok('/api/public/bookings', 'POST', body('Taster lesson', people(8, { size: 'S' })), out)
  await refused(409, '/api/public/bookings', 'POST', body('Kids club', people(1, { size: 'XS' })), out)
})
await test('wetsuits run out by size', async () => {
  await ok('/api/tides', 'POST', { date: '2027-03-16', time: '10:00', coaches: 4 })
  T = (await bay()).tides[1].id
  await refused(409, '/api/public/bookings', 'POST', body('Taster lesson', people(5, { size: 'XXS' })), out)
  await ok('/api/public/bookings', 'POST', body('Taster lesson', people(4, { size: 'XXS' })), out)
  await refused(409, '/api/public/bookings', 'POST', body('Taster lesson', people(1, { size: 'XXS' })), out)
})
await test('calling off tells everyone', async () => {
  const t = (await ok('/api/beach')).tides[0]
  await ok(`/api/tides/${t.id}/off`, 'POST', { why: 'Big swell' }, { cookie: sam })
  const v = await mine()
  assert.deepEqual([v.state, v.note], ['called off', 'Big swell'])
  assert.equal((await ok('/api/outbox')).filter((m) => m.subject.includes('called off')).length, 2)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('surf_sessions', {})).content[0].text; assert.ok(t.includes('2027-03-16') && !t.includes('@')) })
await h.screens([['Tides', 'Add session'], ['Admin', 'API keys'], ['Beach', 'called off']], { start: '/?admin', publicPages: ['/?booking=' + token] })
await h.done()
