import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T07:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let cod, token
const counter = () => ok('/api/counter')
const lot = async () => (await counter()).landings.find((l) => l.id === cod)
const hold = (grams, status) => { const body = { landing: cod, grams, prep: 'whole', name: 'N', email: 'n@example.test' }; return status ? refused(status, '/api/public/reserve', 'POST', body, out) : ok('/api/public/reserve', 'POST', body, out) }
const order = async (ref) => (await counter()).orders.find((o) => o.ref === ref)

await test('you cannot reserve more than was landed', async () => {
  await ok('/api/boats', 'POST', { name: 'B', skipper: 'S', reg: 'R1' })
  await ok('/api/landings', 'POST', { boat: (await counter()).boats[0].id, species: 'Cod', method: 'Line', ground: 'G', grams: 3000, price_kg: 1000, paid_boat: 1500 })
  cod = (await counter()).landings[0].id
  token = (await hold(2000)).token
  await hold(1500, 409)
  await hold(800)
})
await test('the price follows the scales', async () => {
  const o = await order('F101')
  await refused(409, `/api/orders/${o.id}/collected`, 'POST', { grams: 2500 })
  assert.equal((await ok(`/api/orders/${o.id}/collected`, 'POST', { grams: 2100 })).total, 2100)
  assert.equal((await lot()).left, 100)
})
await test('an uncollected order goes back on sale', async () => {
  await ok(`/api/orders/${(await order('F102')).id}/noshow`, 'POST', {})
  assert.equal((await lot()).left, 900)
})
await test('a parcel traces to its boat', async () => {
  const p = await ok('/api/public/parcel/' + token, 'GET', null, out)
  assert.equal(p.boat + p.reg + p.lot, 'BR1HC270301-1')
  assert.ok(!JSON.stringify(await ok('/api/public/catch', 'GET', null, out)).includes('paid_boat'))
})
await test('old fish stops selling and is binned', async () => {
  time = new Date('2027-03-03T07:00:00')
  await hold(200, 409)
  await ok(`/api/landings/${cod}/bin`, 'POST', {})
  const r = (await ok('/api/boats/report'))[0]
  assert.deepEqual([r.binned, r.takings, r.paid], [900, 2100, 1500])
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('boats_30_days', {})).content[0].text.includes(token)) })
await h.screens([['Boats', 'R1'.slice(0, 0) + 'last 30 days'], ['Settings', 'Webhooks'], ['Counter', 'On the slab']], { publicPages: ['/?catch', '/?parcel=' + token] })
await h.done()
