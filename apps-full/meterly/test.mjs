import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, charge } from './app.mjs'

let clock = new Date('2027-06-01T10:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let mid
const read = (date, value) => ok(`/api/meters/${mid}/readings`, 'POST', { date, value })

await test('bands', () => { assert.deepEqual(charge(250, [[200, 1800], [null, 2600]]).map((l) => l.amount), [3600, 1300]) })
await test('unusual readings are held and block billing', async () => {
  mid = (await ok('/api/meters', 'POST', { serial: 'S1', place: 'P', holder: 'H', email: 'h@example.test', tariffId: 't1' })).id
  await read('2027-01-01', 1000); await read('2027-02-01', 1100); await read('2027-03-01', 1200)
  assert.equal((await read('2027-04-01', 1310)).state, 'ok')
  assert.equal((await read('2027-05-01', 2300)).state, 'check')
  await refused(409, '/api/bills', 'POST', {})
  await ok(`/api/readings/${(await ok('/api/checks'))[0].id}/check`, 'POST', { ok: true })
})
await test('lower readings are refused unless the dial went round', async () => {
  await refused(409, `/api/meters/${mid}/readings`, 'POST', { date: '2027-05-10', value: 10 })
  await refused(400, `/api/meters/${mid}/readings`, 'POST', { date: '2027-07-01', value: 2400 })
  await refused(409, `/api/meters/${mid}/readings`, 'POST', { date: '2027-05-01', value: 2400 })
  const other = (await ok('/api/meters', 'POST', { serial: 'S2', place: 'Q', holder: 'H', email: 'h@example.test', tariffId: 't1', digits: 4 })).id
  await ok(`/api/meters/${other}/readings`, 'POST', { date: '2027-04-01', value: 9950 })
  assert.equal((await ok(`/api/meters/${other}/readings`, 'POST', { date: '2027-05-01', value: 40 })).used, 90)
})
await test('billed once, paid in parts', async () => {
  const r = await ok('/api/bills', 'POST', {})
  assert.equal(r.count, 2)
  const b = (await ok('/api/bills')).find((x) => x.serial === 'S1')
  assert.equal(b.used, 1300); assert.equal(b.total, 1200 + 3600 + 28600)
  await refused(409, '/api/bills', 'POST', {})
  await refused(400, `/api/bills/${b.n}/payments`, 'POST', { amount: b.total + 1 })
  await ok(`/api/bills/${b.n}/payments`, 'POST', { amount: 1000 })
  clock = new Date('2027-07-01T10:00:00')
  assert.equal((await ok('/api/bills')).find((x) => x.n === b.n).late, true)
})
await test('holders send readings and see only theirs', async () => {
  const { token } = (await ok('/api/meters')).find((m) => m.serial === 'S1')
  const p = await ok('/api/public/meter/' + token, 'POST', { value: 2400, date: '2027-01-01' }, out)
  assert.equal(p.readings[0].date, '2027-07-01'); assert.equal(p.bills.length, 1)
})
await test('staff read but do not bill', async () => { const as = { cookie: await h.staff() }; await refused(403, '/api/bills', 'POST', {}, as); await ok('/api/meters', 'GET', null, as) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('meters', {})).content[0].text.includes('token')) })
const link = (await ok('/api/meters'))[0].token
await h.screens([['To check', 'Readings to check'], ['Bills', 'Owed'], ['Tariffs', 'Electricity'], ['Settings', 'Webhooks'], ['Meters', 'S1'.slice(0, 0) + 'P']], { publicPages: ['/?meter=' + link] })
await h.done()
