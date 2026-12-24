import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, trend } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-20T08:00:00') })
const { test, ok, refused } = h
await h.owner()
let sam
const home = (cookie) => ok('/api/home', 'GET', null, cookie ? { cookie } : {})
const log = (date, kg) => ok('/api/weighs', 'POST', { date, kg })

await test('the trend smooths and allows for gaps', async () => {
  const t = trend([{ date: '2027-01-01', grams: 80000 }, { date: '2027-01-02', grams: 81000 }, { date: '2027-01-09', grams: 80000 }])
  assert.deepEqual([t[1].trend, t[2].trend], [80100, 80048])
})
await test('one a day; a rate needs a week', async () => {
  await refused(400, '/api/weighs', 'POST', { kg: 5 })
  await refused(400, '/api/weighs', 'POST', { kg: 80, date: '2027-04-01' })
  await log('2027-03-01', 90)
  await log('2027-03-01', 80)
  await log('2027-03-03', 79.5)
  let d = await home()
  assert.deepEqual([d.points.length, d.weekly], [2, null])
  await log('2027-03-20', 78)
  await ok('/api/goal', 'POST', { kg: 76 })
  d = await home()
  assert.ok(d.weekly < 0 && d.eta > '2027-03-20')
  assert.deepEqual([d.fortnight.at(-1).stage, d.fortnight[0].stage], ['logged', 'skipped'])
  await ok('/api/goal', 'POST', { kg: 90 })
  assert.equal((await home()).eta, null)
})
await test('numbers are private', async () => { sam = await h.staff(); assert.equal((await home(sam)).points.length, 0); await refused(404, '/api/weighs/2027-03-01', 'DELETE', null, { cookie: sam }) })
await test('export and MCP', async () => { assert.equal((await ok('/api/export')).rows.length, 4); const mcp = await h.mcp(); assert.ok((await mcp('weight_trend', {})).content[0].text.includes('trend_kg')) })
await h.screens([['Goal', 'Set a goal'], ['History', 'Download my readings'], ['Me⚙', 'home screen'], ['Today', 'Weigh in']])
await h.done()
