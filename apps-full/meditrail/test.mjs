import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// 2027-03-08 is a Monday.
let time = new Date('2027-03-08T07:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam
const trail = (cookie) => ok('/api/trail', 'GET', null, cookie ? { cookie } : {})
const sit = async (date, seconds, extra = {}) => { time = new Date(`${date}T07:00:00`); await ok('/api/sits', 'POST', { minutes: 10 }); time = new Date(time.getTime() + seconds * 1000); return ok('/api/sits/end', 'POST', extra) }

await test('timed by the server, short ones not kept', async () => {
  await refused(409, '/api/sits/end', 'POST', {})
  assert.equal((await sit('2027-03-08', 30)).kept, false)
  assert.equal((await sit('2027-03-08', 5000, { note: 'Birds' })).seconds, 600)
  assert.equal((await trail()).sits, 1)
})
await test('a rest day keeps the streak', async () => {
  await refused(400, '/api/plan', 'POST', { minutes: 10, rest: [1, 2, 3, 4] })
  await ok('/api/plan', 'POST', { minutes: 15, rest: [3] })
  await sit('2027-03-09', 120)
  await sit('2027-03-11', 120)
  let t = await trail()
  assert.deepEqual([t.streak, t.plan.minutes, t.trail.at(-2).stage], [3, 15, 'rest'])
  time = new Date('2027-03-13T07:00:00')
  t = await trail()
  assert.equal(t.streak, 0)
  assert.equal(t.trail.at(-2).stage, 'skipped')
})
await test('sits are private', async () => { sam = await h.staff(); assert.equal((await trail(sam)).sits, 0) })
await test('export and MCP', async () => { assert.equal((await ok('/api/export')).rows.length, 4); const mcp = await h.mcp(); assert.ok((await mcp('stillness', {})).content[0].text.includes('minutes')) })
await h.screens([['Trail', 'Four weeks'], ['Plan', 'Your plan'], ['Me⚙', 'home screen'], ['Sit', 'Sit for']])
await h.done()
