import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T12:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let token, sam
const out = { cookie: '' }
const data = () => ok('/api/readings')
const add = (tenths, context = 'fasting', extra = {}) => ok('/api/readings', 'POST', { tenths, context, time: '08:00', ...extra })

await test('ranges depend on when it was taken', async () => {
  await refused(400, '/api/readings', 'POST', { tenths: 900, context: 'fasting', time: '08:00' })
  await refused(400, '/api/readings', 'POST', { tenths: 60, context: 'fasting', time: '08:00', date: '2027-03-11' })
  assert.deepEqual([(await add(75)).band, (await add(75, 'after meal')).band, (await add(35)).band, (await add(60)).band], ['high', 'in range', 'low', 'in range'])
  await add(100, 'fasting', { date: '2027-02-20' })
  const d = await data()
  assert.deepEqual([d.week.count, d.week.inRange, d.week.lows, d.week.highs, d.week.average, d.month.count], [4, 50, 1, 1, 61, 5])
})
await test('targets are the owner’s to set', async () => {
  sam = await h.staff()
  await refused(403, '/api/targets', 'POST', { low: 40, highBefore: 80, highAfter: 90 }, { cookie: sam })
  await refused(400, '/api/targets', 'POST', { low: 80, highBefore: 70, highAfter: 90 })
  await ok('/api/targets', 'POST', { low: 40, highBefore: 80, highAfter: 90 })
  assert.equal((await data()).week.highs, 0)
})
await test('a clinic link reads, marks reviewed, and ends', async () => {
  await ok('/api/links', 'POST', { label: 'Nurse', days: 10 })
  token = (await data()).links[0].token
  assert.equal((await ok('/api/public/clinic/' + token, 'GET', null, out)).readings.length, 5)
  await ok(`/api/public/clinic/${token}/reviewed`, 'POST', {}, out)
  assert.equal((await data()).readings.every((r) => r.stage === 'reviewed'), true)
  time = new Date('2027-03-21T12:00:00')
  await refused(404, '/api/public/clinic/' + token, 'GET', null, out)
  time = new Date('2027-03-10T12:00:00')
})
await test('export and MCP', async () => { assert.equal((await ok('/api/export')).rows.length, 6); const mcp = await h.mcp(); assert.ok((await mcp('glucose_summary', {})).content[0].text.includes('inRange')) })
await h.screens([['Trend', 'Two weeks'], ['Care', 'Clinic link'], ['Me⚙', 'home screen'], ['Log', 'New reading']], { publicPages: ['/?clinic=' + token] })
await h.done()
