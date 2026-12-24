import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, typical } from './app.mjs'

let time = new Date('2027-03-10T07:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let R
const list = () => ok('/api/journeys')
const first = async () => (await list()).journeys[0]
async function journey(day, leave, arrive) {
  time = new Date(`${day}T${leave}:00`)
  await ok(`/api/routes_/${R}/leave`, 'POST', {})
  time = new Date(`${day}T${arrive}:00`)
  await ok(`/api/routes_/${R}/arrive`, 'POST', {})
}

await test('leave at from the guess', async () => {
  assert.equal(typical([10, 12, 40], 30), 40)
  await refused(400, '/api/routes_', 'POST', { name: 'x', by: '25:00', days: [1], guess: 10 })
  await ok('/api/routes_', 'POST', { name: 'Work', by: '09:00', days: [1, 2, 3, 4, 5], guess: 30, ready: 20, buffer: 5 })
  const j = await first()
  R = j.id
  assert.deepEqual([j.leaveAt, j.readyAt, j.inMinutes, j.learned], ['08:25', '08:05', 85, false])
})
await test('learns from real journeys', async () => {
  await journey('2027-03-10', '08:20', '09:00')
  assert.equal((await first()).stage, 'arrived')
  await refused(409, `/api/routes_/${R}/arrive`, 'POST', {})
  await journey('2027-03-11', '08:20', '09:05')
  await journey('2027-03-12', '08:00', '08:42')
  time = new Date('2027-03-15T07:00:00')
  const j = await first()
  assert.deepEqual([j.travel, j.leaveAt, j.learned, j.journeys, j.onTime], [45, '08:10', true, 3, 67])
})
await test('weekends roll to Monday', async () => { time = new Date('2027-03-13T07:00:00'); const j = await first(); assert.deepEqual([j.next, j.inMinutes], ['2027-03-15', null]) })
await test('cancel and privacy', async () => {
  await ok(`/api/routes_/${R}/leave`, 'POST', {})
  await ok(`/api/routes_/${R}/cancel`, 'POST', {})
  assert.equal((await first()).journeys, 3)
  const sam = await h.staff()
  assert.equal((await ok('/api/journeys', 'GET', null, { cookie: sam })).journeys.length, 0)
  await refused(404, `/api/routes_/${R}/leave`, 'POST', {}, { cookie: sam })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('when_to_leave', {})).content[0].text.includes('08:10')) })
await h.screens([['Plan', 'Add a journey'], ['Record', 'Recent'], ['Me⚙', 'home screen'], ['Next', 'Work']])
await h.done()
