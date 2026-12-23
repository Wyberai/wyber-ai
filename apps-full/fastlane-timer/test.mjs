import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T20:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const overview = (cookie) => ok('/api/overview', 'GET', null, cookie ? { cookie } : {})

await test('safety note first, no long fasts', async () => {
  await refused(409, '/api/start', 'POST', {})
  await refused(400, '/api/aim', 'POST', { hours: 36, adult: true })
  await refused(400, '/api/aim', 'POST', { hours: 16 })
  await ok('/api/aim', 'POST', { hours: 16, adult: true })
})
await test('schedule, run, end', async () => {
  let d = await ok('/api/start', 'POST', { at: '2027-03-10T21:00' })
  assert.equal(d.current.stage, 'scheduled')
  await refused(409, '/api/start', 'POST', {})
  time = new Date('2027-03-11T05:00:00')
  d = await overview()
  assert.deepEqual([d.current.stage, d.current.length], ['fasting', 8])
  time = new Date('2027-03-11T13:30:00')
  d = await ok('/api/stop', 'POST', { feel: 'Good' })
  assert.deepEqual([d.current, d.past[0].length, d.past[0].reached, d.streak], [null, 16.5, true, 1])
})
await test('no overlap, short fasts break the streak, forgotten ones are capped', async () => {
  await refused(409, '/api/start', 'POST', { at: '2027-03-11T12:00' })
  await ok('/api/start', 'POST', {})
  time = new Date('2027-03-11T18:30:00')
  assert.equal((await ok('/api/stop', 'POST', {})).streak, 0)
  await ok('/api/start', 'POST', {})
  time = new Date('2027-03-14T09:00:00')
  assert.equal((await ok('/api/stop', 'POST', {})).past[0].length, 24)
})
await test('private to each person', async () => { const sam = await h.staff(); const d = await overview(sam); assert.deepEqual([d.past.length, d.adult], [0, false]) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('fast_status', {})).content[0].text.includes('eating window')) })
await h.screens([['History', 'in a row'], ['Pattern', 'Your pattern'], ['Me⚙', 'home screen'], ['Timer', 'eating window']])
await h.done()
