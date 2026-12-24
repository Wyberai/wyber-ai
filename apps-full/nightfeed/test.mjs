import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T01:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam
const night = () => ok('/api/night')
const at = (t) => { time = new Date(`2027-03-10T${t}:00`) }
const log = (kind, detail, extra = {}, cookie) => ok('/api/events', 'POST', { kind, detail, ...extra }, cookie ? { cookie } : {})

await test('a feed runs until stopped; switching side ends the other', async () => {
  await refused(400, '/api/events', 'POST', { kind: 'feed', detail: 'soup' })
  await log('feed', 'left'); at('01:10'); await log('feed', 'right')
  let n = await night()
  assert.deepEqual([n.feeding.detail, n.recent.filter((e) => !e.ended).length, n.lastSide], ['right', 1, 'right'])
  at('01:25'); await ok('/api/events/stop', 'POST', { kind: 'feed' })
  await refused(409, '/api/events/stop', 'POST', { kind: 'feed' })
})
await test('next feed: the set gap, then the average', async () => {
  let n = await night()
  assert.equal(n.next, new Date('2027-03-10T01:10:00').getTime() + 180 * 60000)
  for (const t of ['03:10', '05:10', '07:10']) { at(t); await log('feed', 'bottle', { ml: 90 }) }
  n = await night()
  assert.equal(n.next, new Date('2027-03-10T09:10:00').getTime())
})
await test('nappies, sleep and totals, from either parent', async () => {
  sam = await h.staff()
  await log('sleep', 'night', { ago: 90 }, sam)
  await ok('/api/events/stop', 'POST', { kind: 'sleep' })
  await log('nappy', 'wet', {}, sam)
  const t = (await night()).totals.at(-1)
  assert.deepEqual([t.feeds, t.ml, t.nappies, t.sleep], [5, 270, 1, 1.5])
  assert.equal((await night()).recent[0].who, 'Sam Staff')
})
await test('export and MCP', async () => { assert.equal((await ok('/api/export')).rows.length, 8); const mcp = await h.mcp(); assert.ok((await mcp('baby_log_today', {})).content[0].text.includes('next_likely')) })
await h.screens([['Log', 'Download the log'], ['Week', 'Feeds a day'], ['Me⚙', 'home screen'], ['Now', 'Bottle']])
await h.done()
