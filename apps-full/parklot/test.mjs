import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let a1, token
const lot = () => ok('/api/lot')
const hold = (plate, status, bay = a1) => { const body = { bay, plate, email: 'd@example.test' }; return status ? refused(status, '/api/public/hold', 'POST', body, out) : ok('/api/public/hold', 'POST', body, out) }
const gate = (dir, plate) => ok('/api/gate/' + dir, 'POST', { plate })
const at = (t) => { time = new Date(t) }

await test('one bay, one car; a hold lapses', async () => {
  a1 = (await lot()).bays.find((b) => b.code === 'A1').id
  await hold('ab 12-cde')
  await hold('XYZ999', 409)
  await hold('AB12CDE', 409, (await lot()).bays.find((b) => b.code === 'A2').id)
  at('2027-03-01T09:31:00')
  token = (await hold('XYZ999')).token
})
await test('the public map shows no plates', async () => {
  assert.ok(!JSON.stringify(await ok('/api/public/lot', 'GET', null, out)).includes('XYZ'))
})
await test('the gate uses the hold, or the first free car bay', async () => {
  assert.deepEqual(await gate('in', 'xyz999'), { bay: 'A1', booked: true })
  assert.deepEqual(await gate('in', 'NEW111'), { bay: 'A2', booked: false })
  await refused(409, '/api/gate/in', 'POST', { plate: 'NEW111' })
  await refused(409, '/api/bays/' + a1, 'POST', { closed: true })
})
await test('grace, hourly and daily cap', async () => {
  at('2027-03-01T09:40:00')
  assert.equal((await gate('out', 'NEW111')).fee, 0)
  at('2027-03-01T11:32:00')
  const r = await gate('out', 'XYZ999')
  assert.equal(r.fee, 750)
  await ok(`/api/stays/${r.id}/paid`, 'POST', { how: 'card' })
  await refused(409, `/api/stays/${r.id}/paid`, 'POST', { how: 'card' })
  await gate('in', 'LONG22')
  at('2027-03-02T14:00:00')
  assert.equal((await gate('out', 'LONG22')).fee, 1500 + 750)
})
await test('a pass parks free until it ends', async () => {
  await ok('/api/passes', 'POST', { plate: 'VIP1', name: 'V', months: 1 })
  await gate('in', 'VIP1')
  at('2027-03-02T20:00:00')
  assert.equal((await gate('out', 'VIP1')).fee, 0)
  assert.equal((await ok('/api/takings')).days[0].value, 750)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('takings_30_days', {})).content[0].text.includes('LONG22')) })
await h.screens([['Takings', 'VIP1'], ['Settings', 'Webhooks'], ['Gate', 'To collect']], { publicPages: ['/?park', '/?stay=' + token] })
await h.done()
