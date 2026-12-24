import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, weekendOf, fits } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let V, token, sam
const out = { cookie: '' }
const body = (p, date, extra) => ({ package: V.packages[p].id, date, couple: 'A and B', guests: 10, email: 'ab@example.test', phone: '1', ...extra })
const hold = async (p, date) => (await ok('/api/public/weddings', 'POST', body(p, date), out)).token
const mine = () => ok('/api/public/wedding/' + token, 'GET', null, out)
const act = (b) => ok('/api/public/wedding/' + token, 'POST', b, out)
const book = () => ok('/api/book')

await test('weekends and seasons', async () => {
  assert.deepEqual([weekendOf('2027-07-11'), weekendOf('2027-07-10'), weekendOf('2027-07-07')], ['2027-07-09', '2027-07-09', '2027-07-07'])
  assert.deepEqual([fits('Summer', '2027-07-10'), fits('Summer', '2027-07-07'), fits('Midweek', '2027-07-07'), fits('Winter', '2027-07-10')], [true, false, true, false])
  V = await ok('/api/public/venue', 'GET', null, out)
  const d = (await ok(`/api/public/dates?package=${V.packages[1].id}`, 'GET', null, out)).dates
  assert.equal(d[0], '2027-04-03')
})
await test('one couple a weekend; holds lapse', async () => {
  token = await hold(1, '2027-10-02')
  await refused(409, '/api/public/weddings', 'POST', body(0, '2027-10-01'), out)
  await refused(400, '/api/public/weddings', 'POST', body(4, '2027-05-12', { guests: 40 }), out)
  await hold(0, '2027-09-25')
  time = new Date('2027-03-25T09:00:00')
  assert.equal((await mine()).state, 'lapsed')
  time = new Date('2027-03-10T09:00:00')
  token = await hold(1, '2027-10-02')
})
await test('payment schedule and run sheet', async () => {
  sam = await h.staff()
  const w = (await book()).weddings.find((x) => x.date === '2027-10-02')
  await refused(403, `/api/weddings/${w.id}/confirm`, 'POST', {}, { cookie: sam })
  await refused(409, '/api/public/wedding/' + token, 'POST', { what: 'plan', at: '15:00' }, out)
  await ok(`/api/weddings/${w.id}/confirm`, 'POST', {})
  let v = await mine()
  assert.deepEqual(v.payments.map((p) => [p.amount, p.due]), [[130000, '2027-03-10'], [260000, '2027-04-03'], [130000, '2027-09-04']])
  await ok(`/api/payments/${v.payments[0].id}`, 'POST', {})
  await refused(403, '/api/public/wedding/' + token, 'POST', { what: 'remove', entry: v.plan[0].id }, out)
  await refused(400, '/api/public/wedding/' + token, 'POST', { what: 'plan', at: '29:00' }, out)
  const add = { at: '15:30', who: 'Gran' }
  add.what = 'plan'
  v = await act(add)
  assert.equal(v.plan.length, 5)
})
await test('MCP shows overdue money, not contacts', async () => {
  time = new Date('2027-05-01T09:00:00')
  const mcp = await h.mcp()
  const t = (await mcp('venue_calendar', {})).content[0].text
  assert.ok(t.includes('Second payment') && !t.includes('@'))
})
await h.screens([['Money', 'Balance'], ['Packages', 'Elopement'], ['Admin', 'API keys'], ['Dates', 'A and B']], { start: '/?admin', publicPages: ['/?ours=' + token] })
await h.done()
