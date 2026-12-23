import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let plan, a, sid
const kitchen = (d) => ok('/api/kitchen?date=' + d)
const view = () => ok('/api/public/me/' + a, 'GET', null, out)
const pause = (from, to, status, resume) => { const body = { from, to, resume }; return status ? refused(status, '/api/public/me/' + a, 'POST', body, out) : ok('/api/public/me/' + a, 'POST', body, out) }
const join = (extra, status) => { const body = { plan, name: 'ann', email: 'a@example.test', phone: '1', area: 'Old Town', address: 'x', ...extra }; return status ? refused(status, '/api/public/join', 'POST', body, out) : ok('/api/public/join', 'POST', body, out) }

await test('areas and capacity', async () => {
  await ok('/api/plans', 'POST', { name: 'Tiny', about: 'a', meals: 4, price: 1000, capacity: 1 })
  plan = (await ok('/api/public/plans', 'GET', null, out)).plans.find((p) => p.name === 'Tiny').id
  await join({ area: 'Elsewhere' }, 400)
  await join({ starts: '2027-03-01' }, 400)
  a = (await join({})).token
  await join({ email: 'b@example.test' }, 409)
})
await test('nothing is cooked until it is paid for', async () => {
  assert.equal((await kitchen('2027-03-02')).route.length, 0)
  sid = (await kitchen('2027-03-02')).subs[0].id
  await ok(`/api/subs/${sid}/pay`, 'POST', {})
  assert.equal((await kitchen('2027-03-02')).route.length, 1)
  assert.equal((await kitchen('2027-03-07')).route.length, 0)
})
await test('pauses close the evening before and keep the meal', async () => {
  await pause('2027-03-03', '2027-03-04')
  assert.equal((await kitchen('2027-03-03')).route.length, 0)
  time = new Date('2027-03-01T22:00:00')
  await pause('2027-03-02', '2027-03-02', 409)
  await pause('2027-03-04', '2027-03-04', 0, true)
  assert.equal((await kitchen('2027-03-04')).route.length, 1)
})
await test('a delivery uses one meal and tins are counted back', async () => {
  time = new Date('2027-03-02T12:00:00')
  await ok('/api/drops/' + sid, 'POST', { state: 'delivered', tins_back: 0 })
  await refused(409, '/api/drops/' + sid, 'POST', { state: 'delivered' })
  assert.deepEqual([(await view()).left, (await view()).tins_out], [3, 1])
  time = new Date('2027-03-04T12:00:00')
  await ok('/api/drops/' + sid, 'POST', { state: 'not home', tins_back: 1 })
  assert.equal((await view()).left, 2)
  assert.equal((await ok(`/api/subs/${sid}/end`, 'POST', {})).unused, 2)
  await pause('2027-03-10', '2027-03-10', 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('cook_count', { date: '2027-03-05' })).content[0].text.includes('example.test')) })
await h.screens([['Subscribers', 'Meals left'], ['Settings', 'Webhooks'], ['Today', 'Route']], { publicPages: ['/?plans', '/?me=' + a] })
await h.done()
