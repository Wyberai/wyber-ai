import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let cid, sid, n, token
const post = (what, body) => ok(`/api/lots/${n}/${what}`, 'POST', body ?? {})
const no = (status, what, body) => refused(status, `/api/lots/${n}/${what}`, 'POST', body ?? {})
const bidder = { name: 'B', email: 'b@example.test' }

await test('reserve within the estimate', async () => {
  cid = (await ok('/api/consignors', 'POST', { name: 'C', email: 'c@example.test', rate: 10 })).id
  await ok('/api/sales', 'POST', { title: 'S', date: '2027-03-10' })
  sid = (await ok('/api/sales'))[0].id
  n = (await ok('/api/lots', 'POST', { consignorId: cid, title: 'Vase' })).number
  await no(400, 'catalogue', { saleId: sid, low: 10000, high: 20000, reserve: 15000 })
  await post('catalogue', { saleId: sid, low: 10000, high: 20000, reserve: 9000 })
})
await test('public bids climb and never show the reserve', async () => {
  const c = await ok('/api/public/catalogue', 'GET', null, out)
  assert.ok(!JSON.stringify(c).includes('reserve'))
  assert.equal(c.sales[0].lots[0].minimum, 5000)
  await ok('/api/public/bid/' + n, 'POST', { ...bidder, amount: 8000 }, out)
  await refused(409, '/api/public/bid/' + n, 'POST', { ...bidder, amount: 8500 }, out)
  await ok('/api/public/bid/' + n, 'POST', { ...bidder, amount: 8800 }, out)
})
await test('hammer rules', async () => {
  await no(409, 'hammer', { hammer: 9000 })
  time = new Date('2027-03-10T09:00:00')
  await no(409, 'hammer', { hammer: 8000 })
  await refused(409, `/api/sales/${sid}/close`, 'POST', {})
  await post('hammer', { hammer: 10000, buyer: 'Paddle 3' })
  const l = (await ok('/api/lots'))[0]
  assert.equal(l.invoice, 12000); assert.equal(l.stage, 'sold')
})
await test('sellers are paid only after the buyer pays', async () => {
  await refused(409, `/api/consignors/${cid}/payout`, 'POST', {})
  await post('received')
  assert.deepEqual(await ok(`/api/consignors/${cid}/payout`, 'POST', {}), { total: 8000, lots: 1 })
  await refused(409, `/api/consignors/${cid}/payout`, 'POST', {})
  token = (await ok('/api/consignors'))[0].token
  const s = await ok('/api/public/seller/' + token, 'GET', null, out)
  assert.equal(s.lots[0].paidOut, true); assert.ok(!JSON.stringify(s).includes('Paddle'))
})
await test('below reserve is unsold and can be offered again', async () => {
  await ok('/api/sales', 'POST', { title: 'T', date: '2027-03-10' })
  const t = (await ok('/api/sales')).find((s) => s.title === 'T').id
  n = (await ok('/api/lots', 'POST', { consignorId: cid, title: 'Chair' })).number
  await post('catalogue', { saleId: t, low: 10000, high: 20000, reserve: 10000 })
  await post('hammer', { hammer: 6000, buyer: 'x' })
  assert.equal((await ok('/api/lots'))[0].stage, 'unsold')
  await post('catalogue', { saleId: t, low: 5000, high: 8000 })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('lots', {})).content[0].text.includes('Paddle')) })
time = new Date('2027-03-01T09:00:00')
await h.screens([['Sales', 'New sale'], ['Consignors', 'Statement'], ['Settings', 'Webhooks'], ['Lots', 'Chair']], { publicPages: ['/?catalogue', '/?seller=' + token] })
await h.done()
