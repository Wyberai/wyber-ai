import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T22:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let N
const journal = (cookie) => ok('/api/journal', 'GET', null, cookie ? { cookie } : {})
const write = (things, extra = {}) => ok('/api/nights', 'POST', { things, ...extra })

await test('draft until all three', async () => {
  await refused(400, '/api/nights', 'POST', { things: ['', ''] })
  await write(['Tea'], { who: 'Rosa' })
  N = (await journal()).tonight.id
  await refused(409, `/api/nights/${N}/keep`, 'POST', {})
  await write(['Tea', 'Sun', 'Bread'], { who: 'Rosa, Dev' })
  const d = await journal()
  assert.deepEqual([d.total, d.tonight.stage, d.streak], [1, 'written', 1])
  await ok(`/api/nights/${N}/keep`, 'POST', {})
})
await test('no back-dating past last night', async () => {
  time = new Date('2027-03-02T22:00:00')
  await refused(400, '/api/nights', 'POST', { date: '2027-02-27', things: ['a'] })
  await write(['a', 'b', 'c'], { who: 'Rosa' })
  const d = await journal()
  assert.deepEqual([d.streak, d.people[0]], [2, { name: 'Rosa', value: 2 }])
})
await test('old kept nights come back', async () => {
  time = new Date('2027-03-20T22:00:00')
  const d = await journal()
  assert.deepEqual([d.lookBack.date, d.streak], ['2027-03-01', 0])
})
await test('nobody else can read them', async () => { const sam = await h.staff(); assert.equal((await journal(sam)).total, 0); await refused(404, `/api/nights/${N}`, 'DELETE', null, { cookie: sam }); assert.equal((await ok('/api/export', 'GET', null, { cookie: sam })).rows.length, 1) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('recent_good_things', {})).content[0].text.includes('Bread')) })
await h.screens([['Back', 'Who keeps turning up'], ['Me⚙', 'home screen'], ['Tonight', 'Three good things']])
await h.done()
