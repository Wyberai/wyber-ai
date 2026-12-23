import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const garden = () => ok('/api/garden')
const job = async (title) => (await garden()).jobs.find((j) => j.title === title)

await test('jobs come round by month', async () => {
  let j = await job('Prune roses')
  assert.deepEqual([j.now, j.last, j.stage], [true, true, 'planned'])
  assert.equal((await job('Feed tomatoes')).now, false)
  await refused(409, `/api/jobs/${(await job('Feed tomatoes')).id}/state`, 'POST', { state: 'done' })
  await ok(`/api/jobs/${j.id}/state`, 'POST', { state: 'done' })
  assert.equal((await job('Prune roses')).stage, 'done')
  time = new Date('2028-03-10T09:00:00')
  assert.equal((await job('Prune roses')).stage, 'planned')
  time = new Date('2027-03-10T09:00:00')
})
await test('beds go thirsty; rain counts', async () => {
  await refused(400, '/api/jobs', 'POST', { title: 'x', months: [13] })
  await ok('/api/beds', 'POST', { name: 'Toms', days: 2 })
  await ok('/api/beds', 'POST', { name: 'Pots', days: 5 })
  let d = await garden()
  assert.ok(d.beds.every((b) => b.thirsty))
  await ok('/api/rain', 'POST', {})
  d = await garden()
  assert.deepEqual([d.beds.map((b) => b.thirsty), d.beds[0].week.at(-1).wet], [[false, false], 'rain'])
  time = new Date('2027-03-12T09:00:00')
  d = await garden()
  assert.deepEqual(d.beds.map((b) => [b.name, b.thirsty]), [['Pots', false], ['Toms', true]])
  await ok(`/api/beds/${d.beds[1].id}/water`, 'POST', {})
  assert.equal((await garden()).beds[1].thirsty, false)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('garden_today', {})).content[0].text.includes('Sow hardy annuals')) })
await h.screens([['Water', 'Add a bed'], ['Year', 'A yearly job'], ['Me⚙', 'home screen'], ['Jobs', 'to do']])
await h.done()
