import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T06:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let V, sam
const vessel = async () => (await ok('/api/deck')).vessels[0]
const result = (i, okay, note) => ok(`/api/items/${i.id}/result`, 'POST', { ok: okay, note }, { cookie: sam })

await test('nothing sails unchecked', async () => {
  await ok('/api/vessels', 'POST', { name: 'Heron' })
  const v = await vessel()
  V = v.id
  assert.deepEqual([v.ready, v.items[0].stage, v.blockers.length], [false, 'due', 5])
  await refused(409, `/api/vessels/${V}/sail`, 'POST', { to: 'x', aboard: 2 })
  sam = await h.staff()
})
await test('a defect on a safety item holds the ship', async () => {
  for (const i of (await vessel()).items.filter((x) => x.critical)) await result(i, true)
  let v = await vessel()
  assert.equal(v.ready, true)
  await refused(403, `/api/vessels/${V}/sail`, 'POST', { to: 'x', aboard: 2 }, { cookie: sam })
  await refused(400, `/api/items/${v.items[2].id}/result`, 'POST', { ok: false })
  await result(v.items[2], false, 'Chain cracked')
  v = await vessel()
  assert.deepEqual([v.ready, v.defects, v.items[2].stage], [false, 1, 'attention'])
  await result(v.items[2], true, 'Replaced')
  await ok(`/api/vessels/${V}/sail`, 'POST', { to: 'Quay', aboard: 20 })
  assert.ok((await ok('/api/deck')).sailings[0].carried.includes('Deck clean'))
})
await test('checks fall due again', async () => {
  time = new Date('2027-03-10T13:00:00')
  assert.deepEqual((await vessel()).blockers, ['Ramp and chains'])
})
await test('export and MCP', async () => { assert.equal((await ok('/api/export')).rows.length, 8); const mcp = await h.mcp(); assert.ok((await mcp('vessel_readiness', {})).content[0].text.includes('Ramp')) })
await h.screens([['Log', 'Sailings'], ['Setup', 'Add a vessel'], ['Me⚙', 'home screen'], ['Deck', 'Heron']])
await h.done()
