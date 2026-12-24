import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-03T10:00:00') // a Wednesday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let G, token, stoken
const mkt = () => ok('/api/public/market', 'GET', null, out)
const order = (items, status) => { const body = { name: 'N', email: 'n@example.test', items }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }
const tent = () => ok('/api/tent')
const stall = (body, status) => (status ? refused(status, '/api/public/stall/' + stoken, 'POST', body, out) : ok('/api/public/stall/' + stoken, 'POST', body, out))

await test('one basket across stalls, limited per week', async () => {
  const d = await mkt()
  assert.equal(d.market, '2027-03-07')
  G = Object.fromEntries(d.stalls.flatMap((s) => s.goods).map((g) => [g.name, g.id]))
  await order({ [G['Comb honey']]: 9 }, 409)
  const r = await order({ [G['Comb honey']]: 8, [G['Veg box']]: 1 })
  token = r.token
  assert.equal(r.total, 8 * 1100 + 1400)
  assert.equal((await mkt()).stalls.find((s) => s.name === 'The Honey Cart').goods.find((g) => g.name === 'Comb honey').left, 0)
  stoken = (await tent()).stalls.find((s) => s.name === 'The Honey Cart').token
})
await test('stalls pack their own lines; shorts come off the bill', async () => {
  const view = await ok('/api/public/stall/' + stoken, 'GET', null, out)
  assert.equal(view.to_pack.length, 1)
  const other = (await tent()).orders[0].lines.find((l) => l.name === 'Veg box')
  await stall({ action: 'packed', line: other.id }, 404)
  await stall({ action: 'short', line: view.to_pack[0].id })
  assert.equal((await ok('/api/public/order/' + token, 'GET', null, out)).total, 1400)
})
await test('collection needs every stall, on the day', async () => {
  const o = (await tent()).orders[0]
  await refused(409, `/api/orders/${o.id}/collect`, 'POST', {})
  time = new Date('2027-03-07T10:00:00')
  await refused(409, `/api/orders/${o.id}/collect`, 'POST', {})
  const veg = (await tent()).stalls.find((s) => s.name === 'Greenacre Veg').token
  await ok('/api/public/stall/' + veg, 'POST', { action: 'packed', line: o.lines.find((l) => l.name === 'Veg box').id }, out)
  await ok(`/api/orders/${o.id}/collect`, 'POST', {})
})
await test('settled after commission, once', async () => {
  const due = (await tent()).settlement[0]
  assert.deepEqual([due.sales, due.commission, due.payable], [1400, 112, 1288])
  await ok(`/api/stalls/${due.id}/settle`, 'POST', {})
  await refused(409, `/api/stalls/${due.id}/settle`, 'POST', {})
})
await test('orders close before market day', async () => {
  time = new Date('2027-03-10T10:00:00')
  token = (await order({ [G['Veg box']]: 1 })).token
  await stall({ action: 'away', on: true })
  await order({ [G['Set honey']]: 1 }, 409)
  time = new Date('2027-03-12T19:00:00')
  assert.equal((await mkt()).market, '2027-03-21')
  await refused(409, `/api/public/order/${token}/cancel`, 'POST', {}, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('picking_totals', {})).content[0].text.includes('example.test')) })
await h.screens([['Stalls', 'To settle'], ['Settings', 'Webhooks'], ['Tent', 'SM102']], { publicPages: ['/?market', '/?order=' + token, '/?stall=' + stoken] })
await h.done()
