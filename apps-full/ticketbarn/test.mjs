import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T19:45:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let gig, other, a
const box = () => ok('/api/box')
const buy = (qty, who, status) => { const body = { gig, qty, name: who, email: who + '@example.test' }; return status ? refused(status, '/api/public/buy', 'POST', body, out) : ok('/api/public/buy', 'POST', body, out) }
const view = (t) => ok('/api/public/order/' + t, 'GET', null, out)
const scan = (g, code) => ok(`/api/gigs/${g}/scan`, 'POST', { code })

await test('never more tickets than the room holds', async () => {
  for (const [title, date] of [['One', '2027-03-10'], ['Two', '2027-03-11']]) await ok('/api/gigs', 'POST', { title, act: 'A', date, doors: '19:30', capacity: 8, price: 1000, fee: 100, costs: 2000, split: 70 })
  ;[gig, other] = (await box()).gigs.map((g) => g.id)
  a = await buy(6, 'a')
  assert.equal(a.total, 6600)
  await buy(1, 'a', 409)
  await buy(3, 'b', 409)
})
await test('a code gets in once, and only to its gig', async () => {
  assert.equal((await scan(other, a.codes[0])).why, 'Ticket is for another gig')
  assert.equal((await scan(gig, a.codes[0].toLowerCase())).admit, true)
  assert.match((await scan(gig, a.codes[0])).why, /Already used at 19:45/)
  assert.equal((await scan(gig, 'NOPE')).admit, false)
})
await test('a refund puts the seat back, until the cut-off', async () => {
  await refused(409, '/api/public/order/' + a.token, 'POST', { code: a.codes[0] }, out)
  await ok('/api/public/order/' + a.token, 'POST', { code: a.codes[1] }, out)
  assert.equal((await box()).gigs[0].left, 3)
  assert.equal((await scan(gig, a.codes[1])).why, 'Refunded')
  time = new Date('2027-03-08T12:00:00')
  await refused(409, '/api/public/order/' + a.token, 'POST', { code: a.codes[2] }, out)
})
await test('the settlement adds up', async () => {
  const s = (await ok('/api/settlements'))[0]
  assert.deepEqual([s.sold, s.face, s.fees, s.actShare, s.barn], [5, 5000, 500, 2100, 1400])
})
await test('cancelling refunds everyone', async () => {
  await ok(`/api/gigs/${gig}/cancel`, 'POST', {})
  assert.ok((await view(a.token)).cancelled)
  await buy(1, 'c', 409)
  assert.ok((await ok('/api/outbox')).some((m) => m.subject === 'Cancelled: One'))
  assert.ok(!JSON.stringify(await ok('/api/public/gigs', 'GET', null, out)).includes('costs'))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('gig_sales', {})).content[0].text.includes('example.test')) })
await h.screens([['Settlements', 'To the act'], ['Settings', 'Webhooks'], ['Box office', 'Orders']], { publicPages: ['/?gigs', '/?order=' + a.token] })
await h.done()
