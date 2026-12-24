import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let clock = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let mid
const apply = (name, extra) => ok('/api/public/apply', 'POST', { name, category: 'food', sells: 'x', email: name + '@example.test', insuredTo: '2028-01-01', ...extra }, out)
const ids = async () => Object.fromEntries((await ok('/api/traders')).map((t) => [t.name, t.id]))
const requests = async () => Object.fromEntries((await ok('/api/markets/' + mid)).requests.map((r) => [r.name, r.id]))
const place = (bid, pitchId, status) => status ? refused(status, `/api/bookings/${bid}/allocate`, 'POST', { pitchId }) : ok(`/api/bookings/${bid}/allocate`, 'POST', { pitchId })
let t, r

await test('only approved, insured traders get dates', async () => {
  await refused(400, '/api/public/apply', 'POST', { name: 'Z', category: 'food', sells: 'x', email: 'z@example.test', insuredTo: '2027-01-01' }, out)
  await apply('a', { power: true }); await apply('b'); await apply('short', { insuredTo: '2027-03-05' })
  await ok('/api/markets', 'POST', { date: '2027-03-06' })
  mid = (await ok('/api/markets')).find((m) => m.date === '2027-03-06').id
  t = await ids()
  await refused(409, `/api/markets/${mid}/request`, 'POST', { traderId: t.a })
  for (const x of Object.values(t)) await ok(`/api/traders/${x}/approve`, 'POST', {})
  await ok(`/api/markets/${mid}/request`, 'POST', { traderId: t.a })
  await ok(`/api/markets/${mid}/request`, 'POST', { traderId: t.b })
  await refused(409, `/api/markets/${mid}/request`, 'POST', { traderId: t.short })
  await refused(409, `/api/markets/${mid}/request`, 'POST', { traderId: t.a })
})
await test('one stall a pitch, power where needed, category limit', async () => {
  r = await requests()
  await place(r.a, 'p13', 409)
  await place(r.a, 'p11')
  await place(r.b, 'p11', 409)
  await ok('/api/settings', 'PATCH', { limit: '1' })
  await place(r.b, 'p12', 409)
  await ok('/api/settings', 'PATCH', { limit: '4' })
  await place(r.b, 'p12')
})
await test('paid pitches need refunding before removal; cancel shows refunds', async () => {
  await ok(`/api/bookings/${r.a}/pay`, 'POST', {})
  await place(r.a, null, 409)
  await refused(409, `/api/bookings/${r.a}/attended`, 'POST', { here: true })
  clock = new Date('2027-03-06T09:00:00')
  await ok(`/api/bookings/${r.a}/attended`, 'POST', { here: true })
  assert.equal((await ok(`/api/markets/${mid}/cancel`, 'POST', {})).refunds, 4500)
})
let token
await test('traders see their own dates', async () => {
  token = (await ok('/api/outbox')).find((m) => m.body.includes('?trader=')).body.split('trader=').pop()
  const p = await ok('/api/public/trader/' + token, 'GET', null, out)
  assert.ok(p.name && Array.isArray(p.dates))
})
await test('staff cannot approve', async () => { const as = { cookie: await h.staff() }; await refused(403, `/api/traders/${t.a}/approve`, 'POST', {}, as) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('traders', {})).content[0].text.includes('token')) })
await h.screens([['Traders', 'short'], ['Takings', 'Fees received'], ['Settings', 'Webhooks'], ['Pitch map', 'Waiting for a pitch']], { publicPages: ['/?apply', '/?trader=' + token] })
await h.done()
