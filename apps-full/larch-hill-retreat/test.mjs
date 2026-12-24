import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, R, token, code
const out = { cookie: '' }
const body = (name, extra) => ({ retreat: R, name, room: 'single', diet: '', phone: '1', email: `${name}@example.test`, ...extra })
const reserve = (name, extra) => ok('/api/public/guests', 'POST', body(name, extra), out)
const desk = () => ok('/api/desk')
const guest = async (name) => (await desk()).retreats.find((r) => r.id === R).guests.find((g) => g.name === name)
const see = (t) => ok('/api/public/stay/' + t, 'GET', null, out)

await test('four singles, then a waiting list', async () => {
  R = (await ok('/api/public/house', 'GET', null, out)).retreats[0].id
  token = (await reserve('Ann')).token
  for (const n of ['B', 'C', 'D']) assert.equal((await reserve(n)).state, 'booked')
  assert.equal((await reserve('Eve')).state, 'waiting')
  await refused(409, '/api/public/guests', 'POST', body('Ann'), out)
  assert.equal((await reserve('Fay', { room: 'shared' })).state, 'booked')
})
await test('a cancellation moves the list up', async () => {
  await ok(`/api/public/stay/${token}/cancel`, 'POST', {}, out)
  sam = await h.staff()
  assert.equal((await guest('Eve')).state, 'booked')
  await refused(409, `/api/public/stay/${token}/cancel`, 'POST', {}, out)
})
await test('vouchers work only once paid', async () => {
  await ok('/api/public/vouchers', 'POST', { amount: 10000, name: 'Ola', forname: 'Gus', email: 'ola@example.test' }, out)
  code = (await desk()).vouchers[0].code
  await refused(409, '/api/public/guests', 'POST', body('Gus', { room: 'shared', voucher: code }), out)
  await ok(`/api/vouchers/${code}`, 'POST', {}, { cookie: sam })
  const g = await reserve('Gus', { room: 'shared', voucher: code.toLowerCase() })
  const v = await see(g.token)
  assert.deepEqual([v.voucher, v.deposit, v.due], [10000, 0, v.price - 10000])
  assert.equal((await desk()).vouchers[0].balance, 0)
  await ok(`/api/public/stay/${g.token}/cancel`, 'POST', {}, out)
  assert.equal((await desk()).vouchers[0].balance, 10000)
})
await test('payments and the house used once at a time', async () => {
  const fay = await guest('Fay')
  await ok(`/api/guests/${fay.id}`, 'POST', { what: 'payment', amount: fay.price }, { cookie: sam })
  await refused(400, `/api/guests/${fay.id}`, 'POST', { what: 'payment', amount: 1 })
  const arrive = (await desk()).retreats[0].arrive
  await refused(409, '/api/retreats', 'POST', { title: 'x', theme: 'Rest', arrive, nights: 2, single: 1000, shared: 900 })
  await ok('/api/retreats', 'POST', { title: 'Zed weekend', theme: 'Rest', arrive: '2027-09-03', nights: 2, single: 40000, shared: 30000 }, { cookie: sam })
  token = (await reserve('Zed', { room: 'shared' })).token
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('weekends', {})).content[0].text; assert.ok(t.includes('Zed weekend') && !t.includes('Ann') && !t.includes('@')) })
await h.screens([['Vouchers', 'Ola'], ['Admin', 'API keys'], ['Weekends', 'Zed weekend']], { start: '/?admin', publicPages: ['/?stay=' + token] })
await h.done()
