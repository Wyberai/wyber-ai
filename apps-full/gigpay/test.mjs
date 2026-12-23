import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T23:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let P, S
const overview = (cookie) => ok('/api/overview', 'GET', null, cookie ? { cookie } : {})

await test('pay from the hourly rate, or as entered', async () => {
  await ok('/api/payers', 'POST', { name: 'Cafe', rate: 1200, days: 7 })
  P = (await overview()).payers[0].id
  assert.equal((await ok('/api/shifts', 'POST', { payer: P, minutes: 90, tips: 500, costs: 300 })).pay, 1800)
  assert.equal((await ok('/api/shifts', 'POST', { payer: P, minutes: 60, pay: 2000, date: '2027-03-09' })).pay, 2000)
  await refused(400, '/api/shifts', 'POST', { payer: P, minutes: 60, date: '2027-03-11' })
})
await test('totals and real hourly rate', async () => {
  const d = await overview()
  assert.deepEqual([d.month.gross, d.month.net, d.month.hourly, d.owed, d.setAside], [4300, 4000, 1600, 3800, 800])
  S = d.shifts[0].id
})
await test('worked, invoiced, late, paid', async () => {
  await ok(`/api/shifts/${S}/pending`, 'POST', {})
  await refused(409, `/api/shifts/${S}/pending`, 'POST', {})
  time = new Date('2027-03-20T09:00:00')
  assert.equal((await overview()).payers[0].late, true)
  await ok(`/api/shifts/${S}/paid`, 'POST', {})
  await refused(409, `/api/shifts/${S}/paid`, 'POST', {})
  assert.equal((await overview()).owed, 2000)
  assert.equal((await ok('/api/export')).rows.length, 3)
})
await test('private to each person', async () => { const sam = await h.staff(); assert.equal((await overview(sam)).shifts.length, 0); await refused(404, '/api/shifts', 'POST', { payer: P, minutes: 60 }, { cookie: sam }) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('money_owed', {})).content[0].text.includes('Cafe')) })
await h.screens([['Totals', 'Set aside'], ['Payers', 'Add a payer'], ['Me⚙', 'home screen'], ['Shifts', 'Owed to you']])
await h.done()
