import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, block } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T18:00:00') })
const { test, ok, refused } = h
await h.owner()
let sam, F
const book = (cookie) => ok('/api/logbook', 'GET', null, cookie ? { cookie } : {})
const flight = (extra = {}) => ({ reg: 'g-abcd', dep: 'egtk', arr: 'egbj', off: '10:00', on: '11:15', day_ldg: 2, ...extra })

await test('block time, over midnight too', async () => {
  assert.equal(block('23:30', '00:45'), 75)
  await ok('/api/flights', 'POST', flight())
  await refused(409, '/api/flights', 'POST', flight())
  await refused(400, '/api/flights', 'POST', flight({ off: '12:00', on: '12:00' }))
  await refused(400, '/api/flights', 'POST', flight({ off: '13:00', night: 999 }))
  await refused(400, '/api/flights', 'POST', flight({ off: '13:00', date: '2027-03-11' }))
  const b = await book()
  assert.deepEqual([b.totals.minutes, b.totals.pic, b.flights[0].dep, b.recency.day.until], [75, 75, 'EGTK', null])
})
await test('recency runs from the oldest landing needed', async () => {
  await ok('/api/flights', 'POST', flight({ date: '2027-03-01', day_ldg: 1 }))
  await ok('/api/flights', 'POST', flight({ date: '2026-01-01', day_ldg: 9 }))
  const r = (await book()).recency
  assert.deepEqual([r.day.have, r.day.until, r.night.have], [3, '2027-05-29', 0])
})
await test('someone else signs, and signed entries stay', async () => {
  sam = await h.staff()
  await ok('/api/flights', 'POST', flight({ pic: false }), { cookie: sam })
  F = (await book(sam)).flights[0].id
  await ok(`/api/flights/${F}/review`, 'POST', {}, { cookie: sam })
  await refused(403, `/api/flights/${F}/sign`, 'POST', {}, { cookie: sam })
  await refused(404, `/api/flights/${F}`, 'DELETE')
  assert.equal((await ok('/api/pilots')).pilots[0].waiting.length, 1)
  await refused(409, `/api/flights/${(await book()).flights[0].id}/sign`, 'POST', {})
  await ok(`/api/flights/${F}/sign`, 'POST', {})
  await refused(409, `/api/flights/${F}`, 'DELETE', null, { cookie: sam })
  const b = await book(sam)
  assert.deepEqual([b.flights[0].state, b.totals.pic], ['signed', 0])
})
await test('export and MCP', async () => { assert.equal((await ok('/api/export')).rows.length, 4); const mcp = await h.mcp(); assert.ok((await mcp('logbook_summary', {})).content[0].text.includes('total_hours')) })
await h.screens([['Log➕', 'Log a flight'], ['Sign', 'Download my logbook'], ['Me⚙', 'home screen'], ['Logbook', 'EGBJ']])
await h.done()
