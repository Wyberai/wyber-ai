import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let clock = new Date('2027-03-01T08:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const sam = (await ok('/api/me', 'GET', null, as)).user.id
const shift = { date: '2027-03-02', start: 600, finish: 1080, unpaid: 30, stationId: 'bar', userId: sam }
let sid

await test('drafts are invisible to staff', async () => {
  sid = (await ok('/api/shifts', 'POST', shift)).id
  assert.equal((await ok('/api/week?date=2027-03-02', 'GET', null, as)).shifts.length, 0)
  await ok('/api/publish', 'POST', { date: '2027-03-04' })
  const w = await ok('/api/week?date=2027-03-02', 'GET', null, as)
  assert.equal(w.shifts.length, 1); assert.equal(w.cost, null)
})
await test('no overlap, short rest or too many hours', async () => {
  await refused(409, '/api/shifts', 'POST', { ...shift, start: 900, finish: 1200 })
  await refused(409, '/api/shifts', 'POST', { ...shift, date: '2027-03-03', start: 180, finish: 600 })
  await ok('/api/profiles/' + sam, 'PATCH', { rate: 1000, maxHours: 8 })
  await refused(409, '/api/shifts', 'POST', { ...shift, date: '2027-03-05' })
  await ok('/api/profiles/' + sam, 'PATCH', { rate: 1000, maxHours: 40 })
  assert.equal((await ok('/api/week?date=2027-03-02')).cost, 7500)
})
await test('open shifts move only when approved', async () => {
  const open = (await ok('/api/shifts', 'POST', { ...shift, date: '2027-03-04', userId: '' })).id
  await ok('/api/publish', 'POST', { date: '2027-03-04' })
  await ok(`/api/shifts/${open}/want`, 'POST', {}, as)
  assert.equal((await ok('/api/week?date=2027-03-04')).shifts.find((s) => s.id === open).userId, null)
  await refused(403, `/api/shifts/${open}/settle`, 'POST', { approve: true }, as)
  await ok(`/api/shifts/${open}/settle`, 'POST', { approve: true })
  assert.equal((await ok('/api/week?date=2027-03-04')).shifts.find((s) => s.id === open).userId, sam)
})
await test('clock in and out on the day only', async () => {
  await refused(409, `/api/shifts/${sid}/punch`, 'POST', {}, as)
  clock = new Date('2027-03-02T10:00:00')
  await ok(`/api/shifts/${sid}/punch`, 'POST', {}, as)
  await ok(`/api/shifts/${sid}/punch`, 'POST', {}, as)
  await refused(409, `/api/shifts/${sid}/punch`, 'POST', {}, as)
})
await test('copying a week keeps the shifts; leave opens them', async () => {
  assert.deepEqual(await ok('/api/copy', 'POST', { from: '2027-03-01', to: '2027-03-08' }), { count: 2, open: 0 })
  await refused(409, '/api/copy', 'POST', { from: '2027-03-01', to: '2027-03-08' })
  await ok('/api/leave', 'POST', { first: '2027-03-09', last: '2027-03-09' }, as)
  await ok('/api/leave/' + (await ok('/api/leave'))[0].id, 'PATCH', { status: 'approved' })
  assert.equal((await ok('/api/week?date=2027-03-09')).shifts.filter((s) => !s.userId).length, 1)
  await refused(409, '/api/shifts', 'POST', { ...shift, date: '2027-03-09' })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('week_rota', { date: '2027-03-02' })).isError) })
clock = new Date()
await h.screens([['Leave', 'Ask for leave'], ['Team', 'weekly limit'], ['Settings', 'Stations'], ['Rota', 'Wage cost']])
await h.done()
