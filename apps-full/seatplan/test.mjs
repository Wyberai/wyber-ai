import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T08:30:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const floor = (date = '2027-03-01', o) => ok('/api/floor?date=' + date, 'GET', null, o)
const desk = async (label, date, o) => (await floor(date, o)).desks.find((d) => d.label === label)
const book = (deskId, date, o) => ok('/api/bookings', 'POST', { deskId, date }, o)

await test('one desk each, one person a desk', async () => {
  await book('A1', '2027-03-01', as)
  await refused(409, '/api/bookings', 'POST', { deskId: 'A1', date: '2027-03-01' })
  await refused(409, '/api/bookings', 'POST', { deskId: 'A2', date: '2027-03-01' }, as)
  await refused(409, '/api/bookings', 'POST', { deskId: 'A2', date: '2027-04-01' }, as)
  await refused(400, '/api/bookings', 'POST', { deskId: 'A2', date: '2027-02-01' }, as)
})
await test('only you or an admin can give up your desk', async () => {
  await book('B1', '2027-03-01')
  const theirs = (await desk('B1')).booking
  await refused(403, '/api/bookings/' + theirs, 'DELETE', null, as)
  await refused(403, `/api/bookings/${theirs}/checkin`, 'POST', {}, as)
  await ok(`/api/bookings/${theirs}/checkin`, 'POST', {})
})
await test('no check-in by ten frees the desk', async () => {
  time = new Date('2027-03-01T10:30:00')
  assert.equal((await desk('A1')).by, null)
  assert.ok((await desk('B1')).by)
  await book('A1', '2027-03-01', as)
  assert.equal((await desk('A1', '2027-03-01', as)).checked, true)
  const u = await ok('/api/usage')
  assert.equal(u.days[0].missed, 1); assert.equal(u.days[0].used, 2)
})
await test('removing a desk cancels what is ahead', async () => {
  await book('C1', '2027-03-02')
  await ok('/api/desks/C1/remove', 'POST', {})
  assert.equal(await desk('C1', '2027-03-02'), undefined)
  await book('C2', '2027-03-02')
  await refused(409, '/api/desks', 'POST', { label: 'A1', col: 9, row: 9 })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('usage', {})).isError) })
await h.screens([['Usage', 'desks'], ['Settings', 'Webhooks'], ['Floor', 'You have desk B1']])
await h.done()
