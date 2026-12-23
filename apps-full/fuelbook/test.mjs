import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let C, sam
const garage = () => ok('/api/garage')
const car = async () => (await garage()).cars[0]
const fill = (date, odometer, litres, cost, extra = {}, call) => ok('/api/fills', 'POST', { car: C, date, odometer, ml: litres * 1000, cost, ...extra }, call)

await test('the odometer only goes forward', async () => {
  await ok('/api/cars', 'POST', { name: 'Hatch', reg: 'ab1' })
  C = (await car()).id
  await fill('2027-03-01', 1000, 40, 6000)
  await refused(400, '/api/fills', 'POST', { car: C, odometer: 900, ml: 1000, cost: 1 })
  await refused(400, '/api/fills', 'POST', { car: C, date: '2027-02-01', odometer: 1200, ml: 1000, cost: 1 })
  await refused(400, '/api/fills', 'POST', { car: C, date: '2027-03-11', odometer: 2000, ml: 1000, cost: 1 })
})
await test('economy between full tanks, part fills carried over', async () => {
  await fill('2027-03-03', 1200, 10, 1500, { full: false })
  await fill('2027-03-05', 1500, 20, 3000)
  const c = await car()
  assert.deepEqual([c.fills[0].economy, c.fills[1].economy, c.fills[2].economy, c.fuel, c.distance, c.perKm], [6, null, null, 10500, 500, 9])
  await ok('/api/costs', 'POST', { car: C, what: 'Wash', amount: 500 })
  assert.equal((await car()).perKm, 10)
})
await test('a driver’s fill waits to be checked', async () => {
  sam = await h.staff()
  await fill('2027-03-09', 2000, 30, 4500, {}, { cookie: sam })
  const f = (await car()).fills[0]
  assert.equal(f.stage, 'pending')
  await refused(403, `/api/fills/${f.id}/check`, 'POST', {}, { cookie: sam })
  await refused(403, `/api/fills/${f.id}`, 'DELETE', null, { cookie: sam })
  await ok(`/api/fills/${f.id}/check`, 'POST', {})
  assert.equal((await car()).fills[0].stage, 'checked')
})
await test('renewals, export and MCP', async () => {
  await ok('/api/renewals', 'POST', { car: C, what: 'Insurance', due: '2027-03-30' })
  assert.equal((await car()).renewals[0].soon, true)
  assert.equal((await ok('/api/export')).rows.length, 6)
  const mcp = await h.mcp()
  assert.ok((await mcp('running_costs', {})).content[0].text.includes('Insurance'))
})
await h.screens([['Real cost', 'Litres per 100 km'], ['Costs', 'Remind me'], ['Me⚙', 'home screen'], ['Fill', 'Log a fill']])
await h.done()
