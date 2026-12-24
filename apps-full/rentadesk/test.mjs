import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T07:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let d, m, other, r
const space = (q = '') => ok('/api/space' + q)
const me = (body, status, t = m.token) => (status ? refused(status, '/api/public/me/' + t, 'POST', body, out) : ok('/api/public/me/' + t, 'POST', body, out))
const slot = (date, start, hours = 1) => ({ room: r.id, date, start, hours })

await test('rooms cannot be double booked or run past closing', async () => {
  await ok('/api/members', 'POST', { name: 'A', email: 'a@example.test', plan: 'Flex' })
  await ok('/api/members', 'POST', { name: 'B', email: 'b@example.test', plan: 'Desk' })
  d = await space(); [m, other] = d.members; r = d.rooms[0]
  await me(slot('2027-03-02', 9, 3))
  await me(slot('2027-03-02', 11), 409, other.token)
  await me(slot('2027-03-02', 19, 2), 400)
  await me(slot('2027-03-05', 9))
})
await test('others see busy, not who', async () => {
  const v = await ok('/api/public/me/' + other.token + '?date=2027-03-02', 'GET', null, out)
  assert.equal(v.busy.length, 1)
  assert.ok(!JSON.stringify(v).includes('"A"'))
})
await test('cancelling is free until the day before and only your own', async () => {
  const b = (await ok('/api/public/me/' + m.token, 'GET', null, out)).bookings
  await me({ action: 'cancel', booking: b[0].id }, 404, other.token)
  time = new Date('2027-03-02T07:00:00')
  await me({ action: 'cancel', booking: b[0].id }, 409)
  await me({ action: 'cancel', booking: b[1].id })
})
await test('billing charges only hours over the plan, once', async () => {
  await refused(409, '/api/billing', 'POST', { month: '2027-03' })
  time = new Date('2027-04-01T09:00:00')
  assert.equal((await ok('/api/billing', 'POST', { month: '2027-03' })).raised, 2)
  assert.equal((await ok('/api/billing', 'POST', { month: '2027-03' })).raised, 0)
  const bill = (await ok('/api/invoices')).find((i) => i.name === 'A')
  assert.deepEqual([bill.fee, bill.extra, bill.total], [9000, r.rate, 9000 + r.rate])
})
await test('an ended member cannot book', async () => {
  await ok(`/api/members/${m.id}/end`, 'POST', {})
  await me(slot('2027-04-05', 9), 409)
  await me({ action: 'checkin' }, 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('in_today', {})).content[0].text.includes(m.token)) })
await h.screens([['Members', 'B'], ['Billing', '2027-03'], ['Settings', 'Webhooks'], ['Rooms', r.name]], { publicPages: ['/?me=' + other.token] })
await h.done()
