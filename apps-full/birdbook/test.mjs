import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let sam, S
const book = (cookie) => ok('/api/book', 'GET', null, cookie ? { cookie } : {})
const add = (b) => ok('/api/sightings', 'POST', { species: 'robin', place: 'Garden', how: 'seen', ...b })

await test('names are tidied and new birds announced', async () => {
  assert.deepEqual(await add({}), { species: 'Robin', new_to_list: true })
  assert.equal((await add({ species: '  ROBIN ' })).new_to_list, false)
  await add({ species: 'Cuckoo', how: 'heard' })
  await refused(400, '/api/sightings', 'POST', { species: 'x', place: 'y', how: 'seen', date: '2027-04-01' })
  assert.equal((await book()).stats.life.length, 1)
})
await test('confirmation needs someone else', async () => {
  await add({ species: 'Osprey', place: 'Secret lake', sensitive: true })
  S = (await book()).sightings[0].id
  sam = await h.staff()
  await refused(409, `/api/sightings/${S}/confirm`, 'POST', {})
  await ok(`/api/sightings/${S}/confirm`, 'POST', {}, { cookie: sam })
  assert.equal((await book()).sightings[0].stage, 'confirmed')
})
await test('sensitive places stay with the finder', async () => {
  assert.equal((await book(sam)).sightings[0].place, 'Place kept private')
  assert.equal((await book()).sightings[0].place, 'Secret lake')
  await refused(403, `/api/sightings/${S}`, 'DELETE', null, { cookie: sam })
  const mcp = await h.mcp()
  assert.ok(!(await mcp('recent_birds', {})).content[0].text.includes('Secret'))
})
await test('export is your own', async () => { assert.equal((await ok('/api/export')).rows.length, 5); assert.equal((await ok('/api/export', 'GET', null, { cookie: sam })).rows.length, 1) })
await h.screens([['Latest', 'Osprey'], ['Lists', 'Life list'], ['Me⚙', 'home screen'], ['Record', 'What did you see']])
await h.done()
