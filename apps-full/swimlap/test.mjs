import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T07:00:00') })
const { test, ok, refused } = h
await h.owner()
let S, sam
const data = (cookie) => ok('/api/swims', 'GET', null, cookie ? { cookie } : {})
const rep = (stroke, lengths, seconds) => ok(`/api/swims/${S}/rep`, 'POST', { stroke, lengths, seconds })

await test('distance and pace follow the pool', async () => {
  await refused(400, '/api/swims', 'POST', { pool: 5 })
  S = (await ok('/api/swims', 'POST', { pool: 25 })).id
  await refused(409, `/api/swims/${S}/finish`, 'POST', {})
  await refused(400, `/api/swims/${S}/rep`, 'POST', { stroke: 'doggy', lengths: 2 })
  await rep('freestyle', 4, 100); await rep('freestyle', 4, 90); await rep('kick', 2)
  const s = (await data()).swims[0]
  assert.deepEqual([s.metres, s.pace, s.stage], [250, 95, 'in pool'])
  await ok(`/api/swims/${S}/finish`, 'POST', {})
  await refused(409, `/api/swims/${S}/rep`, 'POST', { stroke: 'kick', lengths: 2 })
})
await test('bests, weeks and goal', async () => {
  await ok('/api/goal', 'POST', { metres: 1000 })
  const d = await data()
  assert.deepEqual([d.bests[0].metres, d.bests[0].seconds, d.weeks.at(-1).value, d.goal], [100, 90, 250, 1000])
})
await test('planned swims wait for their day', async () => {
  const p = (await ok('/api/swims', 'POST', { date: '2027-03-12' })).id
  await refused(409, `/api/swims/${p}/start`, 'POST', {})
  assert.equal((await data()).swims[0].stage, 'planned')
})
await test('swims are private', async () => { sam = await h.staff(); assert.equal((await data(sam)).swims.length, 0); await refused(404, `/api/swims/${S}`, 'DELETE', null, { cookie: sam }) })
await test('export and MCP', async () => { assert.equal((await ok('/api/export')).rows.length, 4); const mcp = await h.mcp(); assert.ok((await mcp('swimming_summary', {})).content[0].text.includes('bests')) })
await h.screens([['Log', 'Download my swims'], ['Bests', 'Freestyle bests'], ['Me⚙', 'home screen'], ['Pool', 'Get in']])
await h.done()
