import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T18:00:00') })
const { test, ok, refused } = h
await h.owner()
let A, B, sam
const climb = (cookie) => ok('/api/climb', 'GET', null, cookie ? { cookie } : {})
const of = async (rid, cookie) => (await climb(cookie)).routes.find((r) => r.id === rid)

await test('routes on walls', async () => {
  await ok('/api/routes', 'POST', { wall: 'Cave', name: 'One', colour: 'Red', grade: 2 })
  await ok('/api/routes', 'POST', { wall: 'Cave', name: 'Two', colour: 'Blue', grade: 4 })
  await refused(409, '/api/routes', 'POST', { wall: 'Cave', name: 'One', colour: 'Red', grade: 2 })
  await refused(400, '/api/routes', 'POST', { wall: 'Cave', name: 'Three', colour: 'Red', grade: 12 })
  const d = await climb()
  A = d.routes[0].id; B = d.routes[1].id
})
await test('flash, project, then sent', async () => {
  await ok(`/api/routes/${A}/go`, 'POST', { tries: 1, sent: true })
  await ok(`/api/routes/${B}/project`, 'POST', {})
  assert.equal((await of(B)).stage, 'project')
  await ok(`/api/routes/${B}/go`, 'POST', { tries: 3 })
  assert.equal((await of(B)).stage, 'working')
  await ok(`/api/routes/${B}/go`, 'POST', { tries: 2, sent: true })
  await ok(`/api/routes/${B}/go`, 'POST', { tries: 5, sent: true })
  const d = await climb()
  assert.deepEqual([(await of(A)).flash, (await of(B)).flash, (await of(B)).tries, d.stats.sent, d.stats.hardest, d.stats.flashes, d.stats.days], [true, false, 5, 2, 4, 1, 1])
})
await test('each climber has their own ticks', async () => { sam = await h.staff(); assert.equal((await of(A, sam)).stage, 'untried') })
await test('a reset keeps the history and frees the names', async () => {
  await refused(403, '/api/walls/reset', 'POST', { wall: 'Cave' }, { cookie: sam })
  await ok('/api/walls/reset', 'POST', { wall: 'Cave' })
  await refused(409, `/api/routes/${A}/go`, 'POST', {})
  await ok('/api/routes', 'POST', { wall: 'Cave', name: 'One', colour: 'Pink', grade: 1 })
  assert.equal((await climb()).stats.sent, 2)
  assert.equal((await ok('/api/export')).rows.length, 5)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('climbing_stats', {})).content[0].text.includes('V4')) })
await h.screens([['Progress', 'Grade pyramid'], ['Setting', 'Add a route'], ['Me⚙', 'home screen'], ['Wall', 'One']])
await h.done()
