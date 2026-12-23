import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T18:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const cab = (cookie) => ok('/api/cab', 'GET', null, cookie ? { cookie } : {})
const fare = (f, tip, how) => ok('/api/fares', 'POST', { fare: f, tip, how })

await test('a shift with fares and costs', async () => {
  await refused(409, '/api/fares', 'POST', { fare: 100, how: 'cash' })
  await ok('/api/shifts', 'POST', { float: 1000 })
  await refused(409, '/api/shifts', 'POST', {})
  await fare(2000, 200, 'cash'); await fare(5000, 0, 'card'); await fare(900, 0, 'cash')
  await ok('/api/costs', 'POST', { what: 'Fuel', cents: 1500, cash: true })
  time = new Date('2027-03-10T22:00:00')
  const s = (await cab()).shift
  assert.deepEqual([s.gross, s.fees, s.spent, s.net, s.hourly, s.expected], [8100, 100, 1500, 6500, 1625, 2600])
})
await test('disputed fares are left out', async () => {
  const f = (await cab()).shift.fares[0]
  await ok(`/api/fares/${f.id}/dispute`, 'POST', { why: 'Ran off' })
  const s = (await cab()).shift
  assert.deepEqual([s.expected, s.disputed, s.fares[0].stage], [1700, 900, 'disputed'])
})
await test('cashing up locks it', async () => {
  assert.equal((await ok('/api/cashup', 'POST', { counted: 1650, miles: 40 })).over, -50)
  const d = await cab()
  assert.deepEqual([d.shift, d.past[0].over, d.month.shifts], [null, -50, 1])
  await refused(409, `/api/fares/${d.past[0].fares[1].id}`, 'DELETE')
  assert.equal((await ok('/api/export')).rows.length, 2)
})
await test('each driver sees their own', async () => { const sam = await h.staff(); assert.equal((await cab(sam)).past.length, 0); await refused(404, `/api/fares/${(await cab()).past[0].fares[0].id}`, 'DELETE', null, { cookie: sam }) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('month_earnings', {})).content[0].text.includes('2027-03-10')) })
await h.screens([['Days', '30 days net'], ['Me⚙', 'home screen'], ['Shift', 'Start a shift']])
await h.done()
