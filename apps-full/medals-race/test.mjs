import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, plan } from './app.mjs'

let time = new Date('2027-03-10T07:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let R, sam
const data = (cookie) => ok('/api/training', 'GET', null, cookie ? { cookie } : {})

await test('the plan builds, eases and tapers', async () => {
  const w = plan('2027-03-10', '2027-05-09', 10000, 10000)
  assert.deepEqual([w.length, w[0].monday, w[0].target, w[1].target, w[3].kind, w.at(-2).kind, w.at(-1).kind], [9, '2027-03-08', 10000, 11000, 'easy', 'taper', 'race'])
  assert.ok(w.every((x) => x.target <= 16000 && x.long <= 11000))
})
await test('one race at a time', async () => {
  await refused(400, '/api/races', 'POST', { name: 'x', date: '2027-03-12', metres: 5000 })
  await ok('/api/races', 'POST', { name: 'Ten', date: '2027-05-09', metres: 10000, base: 10000 })
  await refused(409, '/api/races', 'POST', { name: 'y', date: '2027-06-01', metres: 5000 })
  R = (await data()).race.id
})
await test('runs count in their week and give an estimate', async () => {
  await refused(400, '/api/runs', 'POST', { metres: 5000, seconds: 1500, date: '2027-03-11' })
  await ok('/api/runs', 'POST', { metres: 5000, seconds: 1500 })
  await ok('/api/runs', 'POST', { metres: 1000, seconds: 200 })
  const r = (await data()).race
  assert.deepEqual([r.weeks[0].done, r.weeks[0].stage, r.weeks[1].stage, r.estimate], [6000, 'underway', 'ahead', 3127])
  await refused(409, `/api/races/${R}/finish`, 'POST', { seconds: 3000 })
  time = new Date('2027-03-16T07:00:00')
  assert.deepEqual([(await data()).race.weeks[0].stage, (await data()).race.weeks[0].hit], ['completed', false])
})
await test('training is private', async () => { sam = await h.staff(); assert.equal((await data(sam)).race, null); await refused(404, '/api/races/' + R, 'DELETE', null, { cookie: sam }) })
await test('MCP, then the medal', async () => {
  const mcp = await h.mcp()
  assert.ok((await mcp('race_training', {})).content[0].text.includes('days_to_go'))
  time = new Date('2027-05-09T12:00:00')
  await ok(`/api/races/${R}/finish`, 'POST', { seconds: 3100 })
  const d = await data()
  assert.deepEqual([d.race, d.medals[0].finish], [null, 3100])
  time = new Date('2027-03-10T07:00:00')
})
await h.screens([['Runs', 'Log a run'], ['Me⚙', 'home screen'], ['Race', 'training for']])
await h.done()
