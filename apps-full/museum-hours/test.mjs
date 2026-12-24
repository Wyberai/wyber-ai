import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-04T09:00:00') // a Thursday: late night
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let T, token
const page = (d = '2027-03-04') => ok('/api/public/visit?date=' + d, 'GET', null, out)
const book = (tickets, extra = {}, status) => { const body = { date: '2027-03-04', hour: 11, name: 'N', email: 'n@example.test', tickets, ...extra }; return status ? refused(status, '/api/public/book', 'POST', body, out) : ok('/api/public/book', 'POST', body, out) }
const desk = () => ok('/api/desk')

await test('late night prices, members and children', async () => {
  const d = await page()
  T = Object.fromEntries(d.tickets.map((t) => [t.name, t.id]))
  assert.equal((await page('2027-03-08')).slots.length, 0)
  assert.equal((await book({ [T.Adult]: 1 }, { hour: 19 })).total, 1800)
  await book({ [T.Child]: 1 }, {}, 400)
  await book({ [T.Member]: 1 }, { member: 'NOPE' }, 409)
  const m = await ok('/api/members', 'POST', { name: 'M', email: 'm@example.test', until: '2027-06-01' })
  assert.equal((await book({ [T.Member]: 2 }, { member: m.number.toLowerCase() })).total, 0)
  await book({ [T.Member]: 3 }, { member: m.number }, 400)
})
await test('a slot cannot be oversold', async () => {
  await ok('/api/settings', 'PATCH', { slotPeople: '5', building: '6' })
  token = (await book({ [T.Adult]: 3 })).token
  await book({ [T.Adult]: 1 }, {}, 409)
  assert.equal((await page()).slots.find((s) => s.hour === 11).stage, 'full')
})
await test('the building limit counts people actually inside', async () => {
  const v = (await desk()).visits.find((x) => x.people === 3)
  await ok(`/api/visits/${v.id}/arrive`, 'POST', { people: 2 })
  await refused(409, `/api/visits/${v.id}/arrive`, 'POST', { people: 2 })
  await ok('/api/door', 'POST', { change: 4 })
  await refused(409, `/api/visits/${v.id}/arrive`, 'POST', {})
  await refused(409, '/api/door', 'POST', { change: -7 })
  await ok('/api/door', 'POST', { change: -4 })
  await ok(`/api/visits/${v.id}/arrive`, 'POST', {})
  assert.equal((await desk()).live.inside, 3)
})
await test('closing a day cancels and tells bookers', async () => {
  await book({ [T.Adult]: 1 }, { date: '2027-03-06' })
  assert.equal((await ok('/api/closures', 'POST', { date: '2027-03-06', why: 'boiler' })).told, 1)
  await book({ [T.Adult]: 1 }, { date: '2027-03-06' }, 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('how_busy', {})).content[0].text.includes('example.test')) })
await h.screens([['Entry times', 'Members'], ['Settings', 'Webhooks'], ['Door', 'In the building']], { publicPages: ['/?visit-us', '/?visit=' + token] })
await h.done()
