import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, me, S
const plan = (cookie) => ok('/api/plan', 'GET', null, cookie ? { cookie } : {})
const post = (a, body = {}, status) => (status ? refused(status, `/api/sessions_/${S}/${a}`, 'POST', body, { cookie: sam }) : ok(`/api/sessions_/${S}/${a}`, 'POST', body, { cookie: sam }))

await test('the coach writes for athletes', async () => {
  sam = await h.staff()
  me = (await plan()).athletes.find((a) => a.name === 'Sam Staff').id
  await refused(403, '/api/sessions_', 'POST', {}, { cookie: sam })
  await refused(400, '/api/sessions_', 'POST', { athletes: [me], date: '2027-03-01', parts: ['a'], title: 't', minutes: 30 })
  await ok('/api/sessions_', 'POST', { athletes: [me], date: '2027-03-10', parts: ['Warm up', 'Main'], title: 'Intervals', minutes: 40 })
  await ok('/api/sessions_', 'POST', { athletes: [me], date: '2027-03-14', parts: ['Long'], title: 'Long run', minutes: 90 })
  S = (await plan(sam)).mine[0].id
})
await test('start, tick, finish', async () => {
  await post('part', { part: 0 }, 409)
  await post('start')
  await post('part', { part: 0 })
  await post('part', { part: 5 }, 400)
  assert.deepEqual((await plan(sam)).mine[0].ticked, [0])
  await post('finish', { effort: 8, took: 42, note: 'Legs heavy' })
  await post('finish', { effort: 8, took: 42 }, 409)
  const d = await plan(sam)
  assert.deepEqual([d.done[0].effort, d.me.week, d.mine.length], [8, 336, 1])
})
await test('the coach replies; athletes see only theirs', async () => {
  await ok(`/api/sessions_/${S}/reply`, 'POST', { reply: 'Easy day tomorrow' })
  assert.equal((await plan(sam)).done[0].reply, 'Easy day tomorrow')
  assert.equal((await plan(sam)).squad.length, 0)
  await refused(409, `/api/sessions_/${S}`, 'DELETE')
  const later = (await plan(sam)).mine[0].id
  await refused(409, `/api/sessions_/${later}/start`, 'POST', {}, { cookie: sam })
})
await test('a missed session shows', async () => { time = new Date('2027-03-16T09:00:00'); assert.equal((await plan(sam)).mine[0].missed, true); assert.equal((await plan()).squad.find((p) => p.id === me).kept, 50) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('squad_summary', {})).content[0].text.includes('Sam')) })
await h.screens([['Log', 'Load this week'], ['Squad', 'Write a session'], ['Me⚙', 'home screen'], ['Next', 'Nothing planned']])
await h.done()
