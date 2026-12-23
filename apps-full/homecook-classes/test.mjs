import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let C, code, a, b
const kitchen = () => ok('/api/kitchen')
const book = (email, seats, extra = {}) => ok('/api/public/book', 'POST', { class: C, seats, name: 'N', email, ...extra }, out)
const view = (t) => ok('/api/public/place/' + t, 'GET', null, out)
const act = (t, action, status) => (status ? refused(status, '/api/public/place/' + t, 'POST', { action }, out) : ok('/api/public/place/' + t, 'POST', { action }, out))

await test('seats, waiting list and vouchers', async () => {
  await ok('/api/classes', 'POST', { title: 'Pasta', cook: 'Pia', date: '2027-03-20', time: '18:30', seats: 3, minimum: 2, price: 5000, menu: 'm' })
  C = (await kitchen()).classes[0].id
  code = (await ok('/api/vouchers', 'POST', { value: 6000, to_name: 'x' })).code
  a = (await book('a@example.test', 2, { voucher: code })).token
  assert.equal((await view(a)).paid, 6000)
  await book('c@example.test', 1)
  const w = await book('b@example.test', 1)
  b = w.token
  assert.equal(w.state, 'waiting')
  await refused(409, '/api/public/book', 'POST', { class: C, seats: 1, name: 'N', email: 'b@example.test' }, out)
  await refused(400, '/api/public/book', 'POST', { class: C, seats: 1, name: 'N', email: 'd@example.test', voucher: code }, out)
})
await test('a freed seat is offered in turn; voucher restored', async () => {
  await act(a, 'cancel')
  assert.equal((await view(a)).state, 'cancelled')
  assert.equal((await kitchen()).vouchers[0].left_, 6000)
  assert.equal((await view(b)).state, 'offered')
  time = new Date('2027-03-02T11:00:00')
  assert.equal((await view(b)).state, 'missed')
  await act(b, 'accept', 409)
})
await test('late cancellation keeps the money', async () => {
  const late = (await book('e@example.test', 1)).token
  const p = (await kitchen()).classes[0].places.find((x) => x.email === 'e@example.test')
  await ok(`/api/places/${p.id}/paid`, 'POST', {})
  time = new Date('2027-03-17T10:00:00')
  await act(late, 'cancel')
  assert.deepEqual([(await view(late)).state, (await view(late)).paid], ['cancelled', 5000])
})
await test('calling a class off refunds everyone', async () => {
  const d = (await kitchen()).classes[0]
  assert.equal(d.short, true)
  const p = d.places[0]
  await ok(`/api/places/${p.id}/paid`, 'POST', {})
  assert.equal((await ok(`/api/classes/${C}/calloff`, 'POST', { why: 'ill' })).told, 1)
  const r = (await kitchen()).refunds
  assert.deepEqual(r.map((x) => x.paid), [5000])
  await ok(`/api/places/${r[0].id}/refunded`, 'POST', {})
})
await test('MCP', async () => { await ok('/api/classes', 'POST', { title: 'Bread', cook: 'Owen', date: '2027-03-19', time: '09:30', seats: 6, minimum: 3, price: 7000, menu: 'bread' }); const mcp = await h.mcp(); assert.ok((await mcp('at_risk', {})).content[0].text.includes('Bread')) })
await h.screens([['Vouchers', 'Sell voucher'], ['Plan', 'Fewest to run'], ['Settings', 'Webhooks'], ['Classes', 'needs 3 to run']], { publicPages: ['/?classes', '/?place=' + a] })
await h.done()
