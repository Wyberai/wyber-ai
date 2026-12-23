import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let hall, garden, token
const ask = (extra, status) => { const body = { room: hall, date: '2027-03-10', start: 18, hours: 2, weeks: 1, people: 10, name: 'N', email: 'n@example.test', purpose: 'p', ...extra }; return status ? refused(status, '/api/public/request', 'POST', body, out) : ok('/api/public/request', 'POST', body, out) }
const desk = () => ok('/api/desk')
const find = async (ref) => (await desk()).requests.find((r) => r.ref === ref)

await test('hours, capacity and clashes', async () => {
  const d = await desk()
  hall = d.rooms.find((r) => r.name === 'Main hall').id
  garden = d.rooms.find((r) => r.name === 'Garden room').id
  await ask({ start: 21 }, 400)
  await ask({ room: garden, people: 31 }, 409)
  const first = await ask({})
  token = first.token
  assert.equal(first.fee, 5600)
  await ask({ start: 19 }, 409)
  await ask({ start: 20 })
})
await test('a weekly series is all or nothing, members pay less', async () => {
  await ask({ date: '2027-03-03', weeks: 3 }, 409)
  assert.equal((await desk()).requests.length, 2)
  await ok('/api/members', 'POST', { name: 'M', email: 'm@example.test' })
  assert.equal((await ask({ date: '2027-03-11', weeks: 3, email: 'm@example.test' })).fee, Math.round(5600 * 3 * 0.7))
})
await test('pencilled lapses; confirmed holds', async () => {
  const d = await desk()
  const a = d.requests.find((r) => r.ref === 'HH101')
  await ok(`/api/requests/${a.id}/confirm`, 'POST', {})
  time = new Date('2027-03-07T10:00:00')
  const after = await desk()
  assert.deepEqual(after.requests.map((r) => r.ref), ['HH101'])
  await ask({ start: 20 })
})
await test('deposit settled only afterwards, with a reason if kept', async () => {
  const x = await find('HH101')
  await refused(409, `/api/requests/${x.id}/close`, 'POST', { returned: 10000 })
  await ok(`/api/requests/${x.id}/paid`, 'POST', {})
  await refused(409, `/api/public/booking/${token}/cancel`, 'POST', {}, out)
  await refused(409, `/api/requests/${x.id}/close`, 'POST', { returned: 10000 })
  time = new Date('2027-03-11T10:00:00')
  await refused(400, `/api/requests/${x.id}/close`, 'POST', { returned: 4000 })
  await ok(`/api/requests/${x.id}/close`, 'POST', { returned: 4000, why: 'broken chair' })
  assert.equal((await ok('/api/public/booking/' + token, 'GET', null, out)).returned, 4000)
  const pub = JSON.stringify(await ok('/api/public/rooms?date=2027-03-10', 'GET', null, out))
  assert.ok(!pub.includes('example.test'))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('room_availability', { date: '2027-03-18' })).content[0].text.includes('example.test')) })
await h.screens([['Rooms', 'Members'], ['Settings', 'Webhooks'], ['Diary', 'Main hall']], { publicPages: ['/?rooms', '/?booking=' + token] })
await h.done()
