import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T10:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
const shop = () => ok('/api/public/shop', 'GET', null, out)
const desk = () => ok('/api/desk')
let blush, peony, first
const order = (bouquet, date = '2027-03-02', status) => { const body = { bouquet, date, window: '9am to 1pm', recipient: 'R', address: 'A', card: 'hello', buyer: 'B', email: 'b@example.test' }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }
const act = (id, action, status, extra) => (status ? refused(status, '/api/orders/' + id, 'POST', { action, ...extra }) : ok('/api/orders/' + id, 'POST', { action, ...extra }))
const stock = async (n) => (await desk()).stems.find((s) => s.name === n).stock

await test('stems are used when an order is taken', async () => {
  const s = await shop()
  blush = s.bouquets.find((b) => b.name === 'Blush').id; peony = s.bouquets.find((b) => b.name === 'Peony armful').id
  await order(peony, '2027-03-02', 409)
  first = await order(blush)
  assert.equal(await stock('Rose'), 72)
})
await test('windows fill and past days are refused', async () => {
  await order(blush, '2027-02-28', 409)
  await ok('/api/settings', 'PATCH', { perWindow: '1', sameDayUntil: '10' })
  await order(blush, '2027-03-02', 409)
  await order(blush, '2027-03-01', 409)
  assert.deepEqual((await shop()).days[0], { date: '2027-03-02', windows: ['1pm to 6pm'] })
})
await test('a booked order cancels and returns its stems', async () => {
  const o = (await desk()).orders[0]
  await act(o.id, 'cancel')
  assert.equal(await stock('Rose'), 80)
  await act(o.id, 'next', 409)
})
await test('deliveries move in order and only on the day', async () => {
  await ok('/api/settings', 'PATCH', { perWindow: '10', sameDayUntil: '12' })
  await order(blush, '2027-03-01'); await order(blush, '2027-03-02')
  const [now_, later] = (await desk()).orders
  await act(later.id, 'next'); await act(later.id, 'next', 409)
  await act(now_.id, 'next'); await act(now_.id, 'next')
  await act(now_.id, 'failed', 400)
  await act(now_.id, 'failed', 0, { note: 'Nobody in' })
  await act(now_.id, 'next'); await act(now_.id, 'next')
})
await test('bouquets need real stems', async () => {
  await refused(400, '/api/bouquets', 'POST', { name: 'X', about: 'y', price: 1, season: 's', stems: '3 Orchid' })
  await ok('/api/bouquets', 'POST', { name: 'Green', about: 'leaves', price: 900, season: 'all year', stems: '10 eucalyptus' })
  await refused(409, '/api/stems', 'POST', { name: 'Peony', add: -1 })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('deliveries', { date: '2027-03-02' })).content[0].text.includes(first.token)) })
await h.screens([['Stems', 'Can make'], ['Settings', 'Webhooks'], ['Deliveries', 'Today']], { publicPages: ['/?shop', '/?order=' + first.token] })
await h.done()
