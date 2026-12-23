import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let A, B
const home = () => ok('/api/home')
const post = (s, a, body = {}, status) => (status ? refused(status, `/api/spots/${s}/${a}`, 'POST', body) : ok(`/api/spots/${s}/${a}`, 'POST', body))

await test('the messiest is offered first', async () => {
  await ok('/api/spots', 'POST', { name: 'Desk', room: 'Study', every: 7 })
  await ok('/api/spots', 'POST', { name: 'Counter', room: 'Kitchen', every: 2 })
  const d = await home()
  A = d.spots.find((s) => s.name === 'Counter').id
  B = d.spots.find((s) => s.name === 'Desk').id
  assert.equal(d.next.name, 'Counter')
  await post(A, 'skip')
  assert.equal((await home()).next.name, 'Desk')
})
await test('ten minutes at most', async () => {
  await post(B, 'stop', { finished: true }, 409)
  await post(B, 'start')
  await post(B, 'start', {}, 409)
  time = new Date('2027-03-10T09:45:00')
  assert.equal((await post(B, 'stop', { finished: true })).minutes, 10)
  assert.equal((await home()).spots.find((s) => s.id === B).stage, 'cleared')
})
await test('unfinished stays messy', async () => {
  time = new Date('2027-03-11T09:00:00')
  await post(A, 'start')
  time = new Date('2027-03-11T09:04:00')
  await post(A, 'stop', { finished: false })
  const d = await home()
  assert.deepEqual([d.stats.weekMinutes, d.stats.cleared, d.stats.streak, d.next.name], [14, 1, 2, 'Counter'])
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('tidy_week', {})).content[0].text.includes('14')) })
await h.screens([['Spots', 'Add a spot'], ['Week', 'Who did it'], ['Me⚙', 'home screen'], ['Go', 'Start ten minutes']])
await h.done()
