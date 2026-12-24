import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T12:00:00') })
const { test, ok, refused } = h
await h.owner()
let W, Shut, A, sam
const log = () => ok('/api/log')
const fish = (extra = {}) => ({ water: W, species: 'Tench', grams: 2000, bait: 'Corn', time: '06:00', ...extra })

await test('close seasons, including over new year', async () => {
  await refused(400, '/api/waters', 'POST', { name: 'x', closed_from: '03-01' })
  await ok('/api/waters', 'POST', { name: 'Open Pool', closed_from: '03-15', closed_to: '06-15' })
  await ok('/api/waters', 'POST', { name: 'Winter', closed_from: '11-01', closed_to: '03-31' })
  const d = await log()
  W = d.waters.find((w) => w.name === 'Open Pool').id; Shut = d.waters.find((w) => w.name === 'Winter').id
  assert.deepEqual(d.waters.map((w) => w.closed), [false, true])
  await refused(409, '/api/catches', 'POST', fish({ water: Shut }))
  await refused(400, '/api/catches', 'POST', fish({ date: '2027-03-11' }))
})
await test('log, return and learn', async () => {
  await ok('/api/catches', 'POST', fish())
  await ok('/api/catches', 'POST', fish({ grams: 2500, time: '20:00' }))
  await ok('/api/catches', 'POST', fish({ species: 'Perch', grams: 500, bait: 'Worm' }))
  const d = await log()
  A = d.catches.find((c) => c.grams === 2000).id
  await ok(`/api/catches/${A}/release`, 'POST', {})
  const w = (await log()).what
  assert.deepEqual([w.total, w.returned, w.baits[0], w.times[0].name, w.best[0].grams, w.best.length], [3, 1, { name: 'corn', value: 2 }, 'Dawn', 2500, 2])
})
await test('only your own catch, unless you run the club', async () => {
  sam = await h.staff()
  await refused(403, `/api/catches/${A}`, 'DELETE', null, { cookie: sam })
  await ok('/api/catches', 'POST', fish({ species: 'Rudd' }), { cookie: sam })
  const theirs = (await log()).catches.find((c) => c.species === 'rudd')
  await ok(`/api/catches/${theirs.id}`, 'DELETE')
})
await test('export and MCP', async () => { assert.equal((await ok('/api/export')).rows.length, 4); const mcp = await h.mcp(); assert.ok((await mcp('waters_open', {})).content[0].text.includes('Winter')) })
await h.screens([['What works', 'Biggest of each'], ['Waters', 'Open Pool'], ['Me⚙', 'home screen'], ['Log', 'Log a catch']])
await h.done()
