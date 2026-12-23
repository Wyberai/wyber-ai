import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let clock = new Date('2027-03-10T12:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
const lease = { unitId: 'u1', tenant: 'Pat', email: 'pat@example.test', first: '2027-03-01', last: '2028-02-28', rent: 100000, dueDay: 5 }
let lid, token

await test('one live lease per unit', async () => {
  lid = (await ok('/api/leases', 'POST', lease)).id
  await refused(409, '/api/leases', 'POST', { ...lease, first: '2027-06-01', last: '2027-07-01' })
  token = (await ok('/api/leases/' + lid)).token
})
await test('rent is raised once a month and paid oldest first', async () => {
  assert.deepEqual(await ok('/api/rent', 'POST', { month: '2027-03' }), { raised: 0 })
  await ok('/api/rent', 'POST', { month: '2027-04' })
  clock = new Date('2027-04-10T12:00:00')
  await ok(`/api/leases/${lid}/payments`, 'POST', { amount: 150000 })
  const a = await ok('/api/leases/' + lid)
  assert.deepEqual(a.charges.map((c) => c.paid), [100000, 50000])
  assert.equal(a.arrears, 50000); assert.equal(a.daysLate, 5)
  assert.equal((await ok('/api/chase', 'POST', {})).sent, 1)
})
await test('ending early drops later rent', async () => {
  await ok('/api/rent', 'POST', { month: '2027-05' })
  await ok(`/api/leases/${lid}/end`, 'POST', { date: '2027-04-30' })
  assert.equal((await ok('/api/leases/' + lid)).charges.length, 2)
})
await test('tenant page shows the account without internal costs', async () => {
  const out = { cookie: '' }
  await ok(`/api/public/tenant/${token}/repairs`, 'POST', { title: 'Leak' }, out)
  await ok('/api/repairs/1', 'PATCH', { status: 'booked', contractor: 'SECRETCO', cost: 9000 })
  const page = await ok('/api/public/tenant/' + token, 'GET', null, out)
  assert.equal(page.owing, 50000); assert.ok(!JSON.stringify(page).includes('SECRETCO'))
  await refused(404, '/api/public/tenant/nope', 'GET', null, out)
})
await test('booking needs a contractor', async () => {
  await ok('/api/repairs', 'POST', { unitId: 'u2', title: 'Door' })
  await refused(400, '/api/repairs/2', 'PATCH', { status: 'booked' })
})
await test('staff cannot change leases', async () => {
  const as = { cookie: await h.staff() }
  await refused(403, '/api/leases', 'POST', { ...lease, unitId: 'u2' }, as)
  await refused(403, '/api/report', 'GET', null, as)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('arrears', {})).isError) })
await h.screens([['Rent', 'Arrears'], ['Repairs', 'Leak'], ['Settings', 'Webhooks'], ['Units', 'Harbour Court']], { publicPages: ['/?tenant=' + token] })
await h.done()
