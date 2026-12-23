import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let clock = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
const make = async (name) => (await ok('/api/vendors', 'POST', { name, category: 'IT', email: 'v@example.test' })).id
const papers = async (vid) => {
  const { token } = await ok('/api/vendors/' + vid)
  for (const kind of ['Insurance', 'Tax certificate']) await ok('/api/public/vendor/' + token, 'POST', { kind, ref: 'x', expires: '2027-06-30' }, out)
  for (const d of (await ok('/api/vendors/' + vid)).docs) await ok(`/api/docs/${d.id}/check`, 'POST', {})
}
let a, b, c

await test('no approval without checked papers', async () => {
  a = await make('A'); b = await make('B')
  await refused(409, '/api/vendors/' + a, 'PATCH', { status: 'approved' })
  const { token } = await ok('/api/vendors/' + a)
  await refused(400, '/api/public/vendor/' + token, 'POST', { kind: 'Insurance', ref: 'x', expires: '2027-01-01' }, out)
  await papers(a)
  await ok('/api/vendors/' + a, 'PATCH', { status: 'approved' })
})
await test('weighted scoring and a reason to overrule it', async () => {
  c = (await ok('/api/comparisons', 'POST', { title: 'T', priceWeight: 50, criteria: [{ name: 'Quality', weight: 50 }], offers: [{ vendorId: a, price: 200000 }, { vendorId: b, price: 100000 }] })).id
  await refused(409, `/api/comparisons/${c}/choose`, 'POST', { vendorId: a })
  await ok(`/api/comparisons/${c}/score`, 'POST', { vendorId: a, criterion: 0, score: 5 })
  await ok(`/api/comparisons/${c}/score`, 'POST', { vendorId: b, criterion: 0, score: 4 })
  const r = (await ok('/api/comparisons'))[0]
  assert.deepEqual(r.rows.map((x) => [x.name, x.score]), [['B', 90], ['A', 75]])
  await refused(409, `/api/comparisons/${c}/choose`, 'POST', { vendorId: b })
  await refused(400, `/api/comparisons/${c}/choose`, 'POST', { vendorId: a })
  await ok(`/api/comparisons/${c}/choose`, 'POST', { vendorId: a, reason: 'Proven here' })
  await refused(409, `/api/comparisons/${c}/score`, 'POST', { vendorId: a, criterion: 0, score: 1 })
})
await test('notice dates', async () => {
  await ok('/api/contracts', 'POST', { vendorId: a, title: 'Host', yearly: 100, ends: '2027-05-01', notice: 60, renews: true })
  let [x] = await ok('/api/contracts')
  assert.equal(x.noticeBy, '2027-03-02'); assert.equal(x.state, 'decide now')
  clock = new Date('2027-03-10T10:00:00')
  await refused(409, `/api/contracts/${x.id}/cancel`, 'POST', {})
  clock = new Date('2027-06-01T10:00:00')
  ;[x] = await ok('/api/contracts')
  assert.equal(x.ends, '2028-05-01')
  await ok(`/api/contracts/${x.id}/cancel`, 'POST', {})
})
await test('papers lapse', async () => { clock = new Date('2027-07-01T10:00:00'); assert.equal((await ok('/api/vendors')).find((v) => v.id === a).ok, false) })
await test('staff cannot approve or choose', async () => { const as = { cookie: await h.staff() }; await refused(403, '/api/vendors/' + b, 'PATCH', { status: 'blocked' }, as); await refused(403, `/api/comparisons/${c}/choose`, 'POST', { vendorId: a }, as) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('suppliers', {})).content[0].text.includes('token')) })
const link = (await ok('/api/vendors/' + a)).token
await h.screens([['Compare', 'chosen: A'], ['Contracts', 'Host'], ['Settings', 'Webhooks'], ['Suppliers', 'needs Insurance']], { publicPages: ['/?supplier=' + link] })
await h.done()
