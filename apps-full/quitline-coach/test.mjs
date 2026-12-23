import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let token, sam
const data = (cookie) => ok('/api/quit', 'GET', null, cookie ? { cookie } : {})

await test('days and money from the quit date', async () => {
  await refused(409, '/api/smoked', 'POST', { smoked: 1 })
  await ok('/api/quit', 'POST', { date: '2027-03-01', perDay: 10, packPrice: 1000, packSize: 20 })
  const q = (await data()).quit
  assert.deepEqual([q.free, q.run, q.saved, q.notSmoked, q.recent.at(-1).stage], [9, 9, 4500, 90, 'today'])
})
await test('a slip restarts the run, not the total', async () => {
  await refused(400, '/api/smoked', 'POST', { smoked: 1, date: '2027-02-01' })
  await ok('/api/smoked', 'POST', { smoked: 2, date: '2027-03-05' })
  let q = (await data()).quit
  assert.deepEqual([q.free, q.run, q.smoked], [8, 4, 2])
  await ok('/api/smoked', 'POST', { smoked: 0, date: '2027-03-05' })
  q = (await data()).quit
  assert.deepEqual([q.free, q.run], [9, 9])
})
await test('cravings show the pattern', async () => {
  await refused(400, '/api/cravings', 'POST', { trigger: 'x' })
  await ok('/api/cravings', 'POST', { trigger: 'coffee' })
  await ok('/api/cravings', 'POST', { trigger: 'coffee', passed: false })
  const i = (await data()).insights
  assert.deepEqual([i.triggers[0].value, i.passed, i.hour], [2, 1, 9])
})
await test('supporters see days only; records are private', async () => {
  token = (await data()).quit.share
  const v = await ok('/api/public/support/' + token, 'GET', null, { cookie: '' })
  assert.deepEqual(Object.keys(v).sort(), ['date', 'free', 'name', 'run', 'service'])
  sam = await h.staff()
  assert.equal((await data(sam)).quit, null)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('quit_progress', {})).content[0].text.includes('smoke_free_days')) })
await h.screens([['Patterns', 'What sets them off'], ['Plan', 'Your plan'], ['Me⚙', 'home screen'], ['Today', 'in a row']], { publicPages: ['/?support=' + token] })
await h.done()
