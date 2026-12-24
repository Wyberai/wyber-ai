import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, clashes } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let sam, P, S
const roster = (cookie) => ok('/api/roster', 'GET', null, cookie ? { cookie } : {})
const act = (what, body = {}, cookie, status) => (status ? refused(status, `/api/shifts/${S}/${what}`, 'POST', body, { cookie }) : ok(`/api/shifts/${S}/${what}`, 'POST', body, cookie ? { cookie } : {}))

await test('overnight clashes are spotted', () => {
  assert.equal(clashes({ date: '2027-03-10', start: '22:00', end_: '06:00' }, { date: '2027-03-11', start: '05:00', end_: '09:00' }), true)
  assert.equal(clashes({ date: '2027-03-10', start: '09:00', end_: '17:00' }, { date: '2027-03-10', start: '17:00', end_: '20:00' }), false)
})
await test('offer and confirm', async () => {
  sam = await h.staff()
  P = (await roster()).people.find((p) => p.name === 'Sam Staff').id
  await ok('/api/shifts', 'POST', { person: P, date: '2027-03-12', start: '09:00', end: '17:00', weeks: 2 })
  await refused(409, '/api/shifts', 'POST', { person: P, date: '2027-03-12', start: '16:00', end: '20:00' })
  const d = await roster(sam)
  assert.deepEqual([d.mine.length, d.mine[0].state, d.mine[0].hours], [2, 'offered', 8])
  S = d.mine[0].id
  await refused(403, `/api/shifts/${S}/confirm`, 'POST', {})
  await act('confirm', {}, sam)
  await act('confirm', {}, sam, 409)
})
await test('swap needs a taker and the manager', async () => {
  await act('swap', { why: 'Exam' }, sam)
  await act('take', {}, sam, 409)
  await refused(409, `/api/shifts/${S}/approve`, 'POST', {})
  await act('take')
  await act('approve', {}, sam, 403)
  await act('approve')
  const d = await roster()
  assert.deepEqual([d.mine[0].id, d.mine[0].state], [S, 'confirmed'])
  assert.equal(d.hours.find((x) => x.name === 'Olive Owner')?.hours ?? d.hours.reduce((t, x) => t + x.hours, 0), 8)
})
await test('staff cannot offer shifts', async () => { await refused(403, '/api/shifts', 'POST', {}, { cookie: sam }) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('coming_shifts', {})).content[0].text.includes('Sam')) })
await h.screens([['Swaps', 'cover'], ['Team', 'Offer a shift'], ['Me⚙', 'home screen'], ['Mine', '2027-03-12']])
await h.done()
