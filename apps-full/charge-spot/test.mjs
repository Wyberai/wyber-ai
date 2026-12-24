import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let C, token, host
const book = (extra, status) => { const body = { charger: C.id, date: '2027-03-01', start: '10:00', mins: 60, name: 'N', email: 'a@example.test', ...extra }; return status ? refused(status, '/api/public/book', 'POST', body, out) : ok('/api/public/book', 'POST', body, out) }
const view = (t) => ok('/api/public/booking/' + t, 'GET', null, out)
const act = (t, body, status) => (status ? refused(status, '/api/public/booking/' + t, 'POST', body, out) : ok('/api/public/booking/' + t, 'POST', body, out))

await test('slots cannot overlap or be in the past', async () => {
  const d = await ok('/api/public/chargers?plug=CCS', 'GET', null, out)
  C = d.chargers.find((c) => c.name === 'Station yard')
  assert.equal(C.stage, 'free')
  await book({ start: '08:00' }, 400)
  token = (await book({})).token
  await book({ start: '10:30', email: 'b@example.test' }, 409)
  await book({ charger: (await ok('/api/public/chargers', 'GET', null, out)).chargers[0].id }, 409)
  await book({ start: '11:00', email: 'b@example.test' })
})
await test('plug in with the code, energy checked, overstay charged', async () => {
  const code = (await view(token)).code
  await act(token, { action: 'start', code }, 409)
  time = new Date('2027-03-01T10:00:00')
  await act(token, { action: 'start', code: '0000' }, 403)
  await act(token, { action: 'start', code })
  time = new Date('2027-03-01T11:30:00')
  await act(token, { action: 'stop', kwh: 500 }, 400)
  const v = await act(token, { action: 'stop', kwh: 30 })
  assert.deepEqual([v.cost, v.idle], [1650, 300])
})
await test('an unused slot lapses and a fault cancels bookings', async () => {
  const b = (await ok('/api/network')).bookings.find((x) => x.email === 'b@example.test')
  assert.equal(b.state, 'no show')
  const later = (await book({ start: '15:00', email: 'c@example.test' })).token
  host = (await ok('/api/network')).chargers.find((c) => c.name === 'Station yard').token
  await ok('/api/public/host/' + host, 'POST', { fault: 'screen dead' }, out)
  assert.equal((await view(later)).state, 'cancelled')
  await book({ start: '16:00', email: 'd@example.test' }, 409)
  await ok('/api/public/host/' + host, 'POST', { fault: '' }, out)
})
await test('host share and payment', async () => {
  const d = await ok('/api/public/host/' + host, 'GET', null, out)
  assert.deepEqual([d.earnings.gross, d.earnings.fee, d.earnings.due], [1950, 293, 1657])
  const s = (await ok('/api/network')).bookings.find((x) => x.state === 'done')
  await ok(`/api/bookings/${s.id}/paid`, 'POST', {})
  await refused(409, `/api/bookings/${s.id}/paid`, 'POST', {})
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('chargers_on_route', { road: 'Coast road' })).content[0].text.includes('Farm gate')) })
await h.screens([['Sessions', 'Station yard'], ['Add charger', 'Price per kWh'], ['Settings', 'Webhooks'], ['Chargers', 'due to host']], { publicPages: ['/?find', '/?booking=' + token, '/?host=' + host] })
await h.done()
