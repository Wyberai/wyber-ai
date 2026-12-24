import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, score, expectedTimes } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T18:00:00') })
const { test, ok, refused } = h
await h.owner()
let G, sam
const home = (cookie) => ok('/api/home', 'GET', null, cookie ? { cookie } : {})
const times = expectedTimes('x.......x.......', 80)
const take = (bpm, taps) => ok('/api/takes', 'POST', { groove: G, pad: 'kick', bpm, taps, score: 100 })

await test('scoring the taps', async () => {
  assert.deepEqual(times, [0, 1500, 3000, 4500])
  assert.equal(score(times, times).score, 100)
  assert.equal(score(times, []).score, 0)
  const late = score(times, times.map((t) => t + 80))
  assert.deepEqual([late.lean, late.score, late.hit], [80, 53, 4])
  assert.ok(score(times, [...times, 700, 900]).score === 75)
})
await test('clean tempo builds up', async () => {
  G = (await home()).grooves[0].id
  assert.deepEqual([(await home()).grooves[0].stage, (await home()).grooves[0].suggested], ['new', 60])
  assert.equal((await take(80, [500])).score, 0)
  assert.equal((await home()).grooves[0].stage, 'loose')
  await take(80, times)
  const g = (await home()).grooves[0]
  assert.deepEqual([g.clean, g.stage, g.suggested, (await home()).streak], [80, 'tight', 84, 1])
  await refused(400, '/api/takes', 'POST', { groove: G, pad: 'cowbell', bpm: 80, taps: [] })
})
await test('your own groove', async () => {
  await refused(400, '/api/grooves', 'POST', { name: 'x', bpm: 90, rows: ['x', 'x', 'x'] })
  await ok('/api/grooves', 'POST', { name: 'Mine', bpm: 90, rows: ['x...............', '................', '................'] })
  const g = (await home()).grooves.at(-1)
  await refused(400, '/api/takes', 'POST', { groove: g.id, pad: 'snare', bpm: 90, taps: [] })
})
await test('takes are private; MCP', async () => { sam = await h.staff(); assert.equal((await home(sam)).streak, 0); const mcp = await h.mcp(); assert.ok((await mcp('drum_progress', {})).content[0].text.includes('clean_bpm')) })
await h.screens([['Make', 'A new groove'], ['Progress', 'Your tempos'], ['Me⚙', 'home screen'], ['Play', 'Mine']])
await h.done()
