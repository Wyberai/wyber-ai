import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let big, small, drv, a, b
const diary = () => ok('/api/diary')
const get = async (cid) => (await diary()).charters.find((c) => c.id === cid)
const q = (o = {}) => ({ customer: 'A', email: 'a@example.test', origin: 'x', destination: 'y', date: '2027-03-10', start: '09:00', finish: '17:00', passengers: 40, km: 100, vehicle: big, ...o })
const accept = async (cid, status) => { const t = (await get(cid)).token; return status ? refused(status, '/api/public/quote/' + t, 'POST', {}, out) : ok('/api/public/quote/' + t, 'POST', {}, out) }
const act = (cid, what, body) => ok(`/api/charters/${cid}/${what}`, 'POST', body ?? {})
const no = (status, cid, what, body) => refused(status, `/api/charters/${cid}/${what}`, 'POST', body ?? {})

await test('quotes are priced from day rate, hours and distance', async () => {
  await ok('/api/vehicles', 'POST', { reg: 'big', seats: 50, rate: 30000, hour: 4000 })
  await ok('/api/vehicles', 'POST', { reg: 'small', seats: 16, rate: 10000, hour: 2000 })
  await ok('/api/drivers', 'POST', { name: 'D' })
  const d = await diary(); [big, small] = d.vehicles.map((v) => v.id); drv = d.drivers[0].id
  await refused(400, '/api/charters', 'POST', q({ vehicle: small }))
  await refused(400, '/api/charters', 'POST', q({ finish: '08:00' }))
  const r = await ok('/api/charters', 'POST', q()); a = r.id
  assert.equal(r.price, 30000 + 8 * 4000 + 100 * 180)
  b = (await ok('/api/charters', 'POST', q({ customer: 'B', start: '16:00', finish: '20:00' }))).id
})
await test('the first to accept holds the coach', async () => {
  await no(409, a, 'pay', { amount: 100 })
  await accept(a)
  await accept(b)
  await act(a, 'pay', { amount: (await get(a)).deposit })
  assert.equal((await get(a)).stage, 'deposit')
  await no(409, b, 'pay', { amount: (await get(b)).deposit })
  await no(400, b, 'vehicle', { vehicle: small })
})
await test('drivers stay within their hours', async () => {
  await act(a, 'driver', { driver: drv })
  const c = (await ok('/api/charters', 'POST', q({ customer: 'C', vehicle: small, passengers: 10, start: '18:00', finish: '23:00' }))).id
  await accept(c); await act(c, 'pay', { amount: (await get(c)).deposit })
  await no(409, c, 'driver', { driver: drv })
  await no(409, a, 'complete')
  time = new Date('2027-03-10T18:00:00')
  await act(a, 'complete')
  await no(409, a, 'cancel')
})
await test('old quotes expire', async () => {
  const e = (await ok('/api/charters', 'POST', q({ customer: 'E', date: '2027-05-01' }))).id
  time = new Date('2027-04-01T09:00:00')
  await accept(e, 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.match((await mcp('needs_a_driver', {})).content[0].text, /C/) })
const dt = (await diary()).drivers[0].token
const qt = (await get((await ok('/api/charters', 'POST', q({ customer: 'F', date: '2027-05-02' }))).id)).token
await h.screens([['Fleet', 'D'], ['Settings', 'Webhooks'], ['Charters', 'F']], { publicPages: ['/?quote=' + qt, '/?driver=' + dt] })
await h.done()
