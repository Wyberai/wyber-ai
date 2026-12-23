import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let oak, birch, valley, date, token
const page = () => ok('/api/public/wood', 'GET', null, out)
const order = (extra, status) => { const body = { wood: oak, zone: valley, date, loads: 2, name: 'N', email: 'n@example.test', phone: '1', address: 'a', ...extra }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }
const batch = async (code) => (await ok('/api/yard')).batches.find((b) => b.code === code)

await test('wet wood is not for sale until it tests dry', async () => {
  const d = await page()
  oak = d.woods.find((w) => w.name === 'Oak').id; birch = d.woods.find((w) => w.name === 'Birch').id
  const z = d.zones.find((x) => x.name === 'Valley'); valley = z.id; date = z.dates[0].date
  assert.equal(date, '2027-03-09')
  assert.equal(d.woods.find((w) => w.name === 'Birch').stage, 'drying')
  await order({ wood: birch }, 409)
  await ok(`/api/batches/${(await batch('BIR-26')).id}/test`, 'POST', { moisture: 19.5 })
  await order({ wood: birch, loads: 1 })
})
await test('delivery days, truck room and stock', async () => {
  await order({ date: '2027-03-10' }, 409)
  const r = await order({ stack: true })
  token = r.token
  assert.equal(r.total, 2 * 14500 + 1000 + 2 * 2500)
  await order({ loads: 4 }, 409)
  await order({ loads: 3 })
  assert.equal((await batch('OAK-25')).loads, 7)
})
await test('cancel returns the wood to its batch', async () => {
  await ok(`/api/public/order/${token}/cancel`, 'POST', {}, out)
  assert.equal((await batch('OAK-25')).loads, 9)
})
await test('delivered is signed for, on or after the day', async () => {
  const o = (await ok('/api/yard')).orders.find((x) => x.state === 'ordered')
  await refused(409, `/api/orders/${o.id}/delivered`, 'POST', { signed: 'x' })
  time = new Date('2027-03-09T09:00:00')
  await refused(400, `/api/orders/${o.id}/delivered`, 'POST', {})
  await ok(`/api/orders/${o.id}/delivered`, 'POST', { signed: 'left as asked', paid: true })
  await refused(409, `/api/orders/${o.id}/cancel`, 'POST', {})
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('stock', {})).content[0].text.includes('OAK-25')) })
await h.screens([['Yard', 'Delivery areas'], ['Settings', 'Webhooks'], ['Deliveries', 'Recently delivered']], { publicPages: ['/?wood', '/?order=' + token] })
await h.done()
