import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, oneRep } from './app.mjs'

let time = new Date('2027-03-08T18:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let push
const today = (cookie) => ok('/api/today', 'GET', null, cookie ? { cookie } : {})
const set = (grams, reps, extra = {}) => ok('/api/sets', 'POST', { exercise: 'Bench press', grams, reps, ...extra })

await test('estimated single', () => { assert.equal(oneRep(100000, 1), 100000); assert.equal(oneRep(60000, 10), 80000) })
await test('a workout from a routine', async () => {
  push = (await today()).routines[0]
  await refused(409, '/api/sets', 'POST', { exercise: 'x', grams: 1, reps: 1 })
  await ok('/api/start', 'POST', { routine: push.id })
  await refused(409, '/api/start', 'POST', { routine: push.id })
  assert.equal((await set(40000, 10, { warmup: true })).workout.moves[0].stage, 'warming up')
  assert.equal((await set(60000, 8)).record, false)
  await ok('/api/finish', 'POST', {})
})
await test('last time and records', async () => {
  time = new Date('2027-03-10T18:00:00')
  const w = await ok('/api/start', 'POST', { routine: push.id })
  assert.deepEqual([w.moves[0].last.date, w.moves[0].last.sets.length, w.moves[0].record], ['2027-03-08', 1, 76000])
  assert.equal((await set(60000, 8)).record, false)
  assert.equal((await set(65000, 8)).record, true)
  assert.equal((await set(90000, 1, { warmup: true })).record, false)
  await refused(400, '/api/sets', 'POST', { exercise: 'Bench press', grams: -5, reps: 3 })
})
await test('an empty workout is dropped', async () => {
  await ok('/api/finish', 'POST', {})
  await ok('/api/start', 'POST', { routine: push.id })
  await ok('/api/finish', 'POST', {})
  const d = await today()
  assert.deepEqual([d.history.length, d.history[0].sets], [2, 2])
})
await test('separate people', async () => { const sam = await h.staff(); assert.equal((await today(sam)).records.length, 0) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('personal_bests', {})).content[0].text.includes('82.333')) })
await h.screens([['Progress', 'Personal bests'], ['Routines', 'New routine'], ['Me', 'home screen'], ['Train', 'Start Push']])
await h.done()
