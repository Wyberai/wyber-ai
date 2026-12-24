import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let V, S, token
const garage = () => ok('/api/garage')

await test('parking and the ticket clock', async () => {
  V = (await garage()).vehicles[0].id
  await refused(400, '/api/spots', 'POST', { vehicle: V, place: 'x', lat: 300, lng: 0 })
  await ok('/api/spots', 'POST', { vehicle: V, place: 'Mall', level: 'B2', minutes: 60, cost: 200, lat: 51.5, lng: -0.1 })
  const s = (await garage()).parked[0]
  S = s.id; token = s.token
  assert.deepEqual([s.left, s.stage, s.map.includes('mlat=51.5')], [60, 'parked', true])
  time = new Date('2027-03-10T09:50:00')
  assert.equal((await garage()).parked[0].stage, 'expiring')
})
await test('extend, share, collect', async () => {
  await ok(`/api/spots/${S}/extend`, 'POST', { minutes: 60, cost: 100 })
  assert.equal((await garage()).parked[0].left, 70)
  const shared = await ok('/api/public/spot/' + token, 'GET', null, { cookie: '' })
  assert.deepEqual([shared.place, shared.level, shared.who], ['Mall', 'B2', undefined])
  await ok(`/api/spots/${S}/collect`, 'POST', {})
  await refused(404, '/api/public/spot/' + token, 'GET', null, { cookie: '' })
  await refused(404, `/api/spots/${S}/collect`, 'POST', {})
})
await test('parking again closes the last one', async () => {
  await ok('/api/spots', 'POST', { vehicle: V, place: 'A' })
  await ok('/api/spots', 'POST', { vehicle: V, place: 'Station', cost: 300 })
  const g = await garage()
  assert.deepEqual([g.parked.length, g.parked[0].place, g.parked[0].left, g.month.spent, g.month.times], [1, 'Station', null, 600, 3])
  token = g.parked[0].token
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('where_is_it_parked', {})).content[0].text.includes('Station')) })
await h.screens([['Park', 'Pin it'], ['History', 'Where you park most'], ['Me⚙', 'home screen'], ['Find', 'Station']], { publicPages: ['/?spot=' + token] })
await h.done()
