import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, plan } from './app.mjs'

let time = new Date('2027-03-10T07:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let C, sam
const home = (cookie) => ok('/api/home', 'GET', null, cookie ? { cookie } : {})
const session = async (day, seconds) => { time = new Date(`${day}T07:00:00`); const r = await ok(`/api/circuits/${C}/start`, 'POST', {}); time = new Date(time.getTime() + seconds * 1000); return ok(`/api/runs/${r.id}/finish`, 'POST', { effort: 6 }) }

await test('the plan has no rest at the end', async () => {
  const p = plan({ moves: ['a', 'b'], work: 30, rest: 10, rounds: 2 })
  assert.deepEqual([p.length, p[0].kind, p.at(-1).kind, p.reduce((t, s) => t + s.seconds, 0)], [8, 'ready', 'work', 155])
})
await test('smashed only when the time was spent', async () => {
  await refused(400, '/api/circuits', 'POST', { name: 'x', moves: '', work: 30 })
  await ok('/api/circuits', 'POST', { name: 'Two', moves: 'a\nb', work: 30, rest: 10, rounds: 2 })
  C = (await home()).circuits.find((c) => c.name === 'Two').id
  assert.equal((await session('2027-03-09', 60)).done, 39)
  assert.equal((await session('2027-03-09', 155)).done, 100)
  assert.equal((await session('2027-03-10', 160)).done, 100)
  const d = await home()
  assert.deepEqual([d.streak, d.circuits.find((c) => c.id === C).stage, d.weeks.at(-1).value], [2, 'smashed', 2])
})
await test('sessions are private', async () => { sam = await h.staff(); const d = await home(sam); assert.deepEqual([d.streak, d.history.length], [0, 0]) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('training_log', {})).content[0].text.includes('streak_days')) })
await h.screens([['Build', 'A new circuit'], ['Log', 'Finished sessions'], ['Me⚙', 'home screen'], ['Train', 'Starter four']])
await h.done()
