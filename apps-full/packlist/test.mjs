import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, parse } from './app.mjs'

process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let T, sam
const bags = (cookie) => ok('/api/bags', 'GET', null, cookie ? { cookie } : {})
const trip = async () => (await bags()).trips[0]

await test('kit lines', () => { assert.deepEqual(parse('Socks /night', 4), { name: 'Socks', qty: 4, vital: 0 }); assert.deepEqual(parse('Passport !', 4), { name: 'Passport', qty: 1, vital: 1 }) })
await test('a list from kits, without doubles', async () => {
  const d = await bags()
  await ok('/api/kits', 'POST', { name: 'Extra', things: ['Phone charger', 'Book'] })
  const extra = (await bags()).kits.at(-1).id
  T = (await ok('/api/trips', 'POST', { name: 'York', leaves: '2027-03-11', nights: 2, kits: [d.kits[0].id, extra] })).id
  const t = await trip()
  assert.equal(t.things.filter((x) => x.name === 'Phone charger').length, 1)
  assert.deepEqual([t.things.length, t.things.find((x) => x.name === 'Socks').qty, t.daysAway, t.missing.length], [8, 2, 1, 3])
  await refused(400, '/api/trips', 'POST', { name: 'x', leaves: '2027-01-01', nights: 1 })
})
await test('two people pack one list', async () => {
  sam = await h.staff()
  const x = (await trip()).things.find((y) => y.name === 'Keys')
  await ok(`/api/things/${x.id}`, 'POST', { state: 'packed' }, { cookie: sam })
  const t = await trip()
  assert.deepEqual([t.packed, t.things.find((y) => y.name === 'Keys').who_name, t.missing.includes('Keys')], [1, 'Sam Staff', false])
  await refused(400, `/api/things/${x.id}`, 'POST', { state: 'lost' })
  await refused(409, `/api/trips/${T}/things`, 'POST', { name: 'keys' })
})
await test('MCP', async () => { const mcp = await h.mcp(); await mcp('add_to_next_trip', { name: 'Snacks' }); assert.ok((await mcp('next_trip_packing', {})).content[0].text.includes('Snacks')) })
await h.screens([['Trips', 'Plan a trip'], ['Kits', 'Add or replace'], ['Me⚙', 'home screen'], ['Pack', 'York']])
await h.done()
