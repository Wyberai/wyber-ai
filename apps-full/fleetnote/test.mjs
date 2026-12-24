import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build)
const { test, ok, refused } = h
await h.owner()
const d = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
const v = async (id) => (await ok('/api/vehicles')).find((x) => x.id === id)
const trip = { vehicleId: 'v1', first: d(0), last: d(1), purpose: 'Trip' }
let bid

await test('bookings cannot overlap or outlive the papers', async () => {
  bid = (await ok('/api/bookings', 'POST', trip)).id
  await refused(409, '/api/bookings', 'POST', trip)
  await refused(409, '/api/bookings', 'POST', { ...trip, vehicleId: 'v2', first: d(20), last: d(21) })
})
await test('odometer only goes forwards', async () => {
  await refused(400, `/api/bookings/${bid}/out`, 'POST', { km: 100 })
  await ok(`/api/bookings/${bid}/out`, 'POST', { km: 48200 })
  await ok(`/api/bookings/${bid}/back`, 'POST', { km: 48350 })
  assert.equal((await v('v1')).odometer, 48350)
})
await test('a service restarts the clocks', async () => {
  assert.ok((await v('v2')).alerts.some((a) => a.text.startsWith('Service')))
  await ok('/api/costs', 'POST', { vehicleId: 'v2', kind: 'service', amount: 20000 })
  assert.equal((await v('v2')).kmLeft, 10000)
})
await test('an unsafe fault grounds the vehicle until fixed', async () => {
  await ok('/api/defects', 'POST', { vehicleId: 'v3', what: 'Tyre split', unsafe: true })
  assert.equal((await v('v3')).state, 'off road')
  await refused(409, '/api/bookings', 'POST', { ...trip, vehicleId: 'v3' })
  const [x] = (await ok('/api/vehicles/v3')).defects
  await ok(`/api/defects/${x.id}/fix`, 'POST', { fix: 'Replaced' })
  assert.equal((await v('v3')).state, 'ready')
})
await test('fuel use comes from the distance between fills', async () => {
  await ok('/api/costs', 'POST', { vehicleId: 'v4', kind: 'fuel', amount: 1, km: 88000, litres: 50 })
  await ok('/api/costs', 'POST', { vehicleId: 'v4', kind: 'fuel', amount: 1, km: 88500, litres: 45 })
  assert.equal((await ok('/api/report')).rows.find((r) => r.plate === 'RW22 PKP').per100, 9)
})
await test('staff cannot edit the fleet or cancel others', async () => {
  const as = { cookie: await h.staff() }
  const other = (await ok('/api/bookings', 'POST', { ...trip, first: d(3), last: d(3) })).id
  await refused(404, '/api/bookings/' + other, 'DELETE', null, as)
  await refused(403, '/api/vehicles', 'POST', { plate: 'X', name: 'x' }, as)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('fleet_status', {})).isError) })
await h.screens([['Bookings', 'Trip'], ['Costs', 'By type'], ['Settings', 'Webhooks'], ['Fleet', 'RW24 VAN']])
await h.done()
