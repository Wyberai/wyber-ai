import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
const base = { title: 'Do', client: 'Cy', email: 'cy@example.test', date: '2027-05-01', start: '18:00', finish: '22:00', roomId: 'r2', guests: 40 }
let a, b, token
const make = async (extra) => (await ok('/api/events', 'POST', { ...base, ...extra })).id
const post = (id, what, body) => ok(`/api/events/${id}/${what}`, 'POST', body ?? {})
const no = (status, id, what, body) => refused(status, `/api/events/${id}/${what}`, 'POST', body ?? {})

await test('capacity and times', async () => {
  await refused(409, '/api/public/enquire', 'POST', { ...base, guests: 61 }, out)
  await refused(400, '/api/events', 'POST', { ...base, finish: '17:00' })
  a = await make(); b = await make({ start: '22:30', finish: '23:59' })
})
await test('a proposal holds the room, with turnaround', async () => {
  await post(a, 'items', { name: 'Food', qty: 40, price: 2500 })
  await post(a, 'propose')
  await no(409, b, 'propose')
  assert.ok((await ok('/api/events/' + b)).clash)
  token = (await ok('/api/events/' + a)).token
})
await test('accept the price shown, then deposit confirms', async () => {
  await no(409, a, 'pay', { amount: 1000 })
  await refused(409, '/api/public/event/' + token, 'POST', { name: 'Cy', total: 1 }, out)
  await ok('/api/public/event/' + token, 'POST', { name: 'Cy', total: 150000 }, out)
  await no(409, a, 'items', { name: 'x', qty: 1, price: 1 })
  await post(a, 'pay', { amount: 1000 })
  assert.equal((await ok('/api/events/' + a)).stage, 'proposal')
  await post(a, 'pay', { amount: 44000 })
  assert.equal((await ok('/api/events/' + a)).stage, 'confirmed')
  await no(400, a, 'pay', { amount: 200000 })
})
await test('delivered only after the day and the balance', async () => {
  await no(409, a, 'deliver')
  time = new Date('2027-05-02T09:00:00')
  await no(409, a, 'deliver')
  await post(a, 'pay', { amount: 105000 })
  await post(a, 'deliver')
})
await test('a lapsed hold frees the room', async () => {
  const c = await make({ date: '2027-08-01' }), d = await make({ date: '2027-08-01' })
  await post(c, 'propose')
  await no(409, d, 'propose')
  time = new Date('2027-06-01T09:00:00')
  await post(d, 'propose')
})
await test('run of show and staff limits', async () => {
  await post(a, 'cues', { time: '19:00', what: 'Speeches', who: 'Jo' })
  const as = { cookie: await h.staff() }
  await refused(403, `/api/events/${b}/propose`, 'POST', {}, as)
  assert.equal((await ok('/api/events/' + a, 'GET', null, as)).cues.length, 1)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('bookings', {})).content[0].text.includes(token)) })
await h.screens([['Money', 'No confirmed bookings'], ['Settings', 'Webhooks'], ['Calendar', 'Coming up']], { publicPages: ['/?enquire', '/?event=' + token] })
await h.done()
