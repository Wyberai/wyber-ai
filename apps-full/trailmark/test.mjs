import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, estimate, length } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let W, token
const overview = (cookie) => ok('/api/overview', 'GET', null, cookie ? { cookie } : {})

await test('times and distances', () => { assert.equal(estimate(10000, 600), 180); assert.ok(Math.abs(length([[54, -2], [54.01, -2]]) - 1112) < 3) })
await test('wishlist, planned, walked', async () => {
  W = (await ok('/api/walks', 'POST', { name: 'Loop', area: 'Moor', metres: 5000, climb: 0 })).id
  assert.equal((await overview()).walks[0].stage, 'wishlist')
  await refused(400, `/api/walks/${W}/plan`, 'POST', { date: '2027-03-01' })
  await ok(`/api/walks/${W}/plan`, 'POST', { date: '2027-03-12' })
  assert.equal((await overview()).walks[0].stage, 'planned')
  await refused(400, `/api/walks/${W}/walked`, 'POST', { minutes: 60, weather: 'x', stars: 3, date: '2027-03-12' })
  await refused(400, `/api/walks/${W}/walked`, 'POST', { minutes: 60, weather: 'x', stars: 3, track: [[200, 0]] })
  await ok(`/api/walks/${W}/walked`, 'POST', { minutes: 70, weather: 'dry', stars: 4, track: [[54, -2], [54.01, -2]] })
  await ok(`/api/walks/${W}/walked`, 'POST', { minutes: 65, weather: 'wet', stars: 2 })
  const d = await overview()
  assert.deepEqual([d.walks[0].stage, d.walks[0].best, d.year.km, d.year.walks], ['walked', 65, 10, 2])
})
await test('sharing leaves the route out', async () => {
  token = (await ok(`/api/walks/${W}/share`, 'POST', { on: true })).share
  const s = await ok('/api/public/walk/' + token, 'GET', null, { cookie: '' })
  assert.deepEqual([s.walked, s.stars], [2, 3])
  assert.ok(!JSON.stringify(s).includes('54.0'))
})
await test('private to each person', async () => { const sam = await h.staff(); assert.equal((await overview(sam)).walks.length, 0); await refused(404, `/api/walks/${W}`, 'DELETE', null, { cookie: sam }) })
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('my_walks', {})).content[0].text; assert.ok(t.includes('Loop') && !t.includes('54.0')) })
await h.screens([['Record', 'Start recording'], ['Year', 'Metres climbed'], ['Me⚙', 'home screen'], ['Walks', 'Walked it']], { publicPages: ['/?walk=' + token] })
await h.done()
