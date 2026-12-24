import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let S, token, sam
const out = { cookie: '' }
const named = (n) => S.pieces.find((p) => p.name === n).id
const body = (piece, date, extra) => ({ piece: named(piece), date, name: 'Jo', email: 'jo@example.test', to_name: 'Al', address: '1 Road', postcode: 'ab1 2cd', ...extra })
const order = async (p, d, e) => (await ok('/api/public/orders', 'POST', body(p, d, e), out)).token
const mine = () => ok('/api/public/order/' + token, 'GET', null, out)
const act = (b) => ok('/api/public/order/' + token, 'POST', b, out)
const bench = (d) => ok('/api/bench?date=' + d)

await test('season, notice, Sundays and bench limit', async () => {
  S = await ok('/api/public/studio', 'GET', null, out)
  await refused(400, '/api/public/orders', 'POST', body('Arch dressing', '2027-03-30'), out)
  await refused(409, '/api/public/orders', 'POST', body('Bridal bouquet', '2027-03-15'), out)
  await refused(409, '/api/public/orders', 'POST', body('Gift posy', '2027-03-14'), out)
  await order('Arch dressing', '2027-05-07')
  await order('Arch dressing', '2027-05-07')
  await refused(409, '/api/public/orders', 'POST', body('Gift posy', '2027-05-07'), out)
  assert.equal((await bench('2027-05-07')).load, 24)
})
await test('weekly flowers roll forward and can be skipped', async () => {
  token = await order('Weekly desk flowers', '2027-03-12', { weekly: true })
  let v = await mine()
  assert.deepEqual([v.price, v.drops.map((d) => d.date)], [3400, ['2027-03-12', '2027-03-19', '2027-03-26', '2027-04-02']])
  await refused(409, '/api/public/order/' + token, 'POST', { what: 'skip', drop: v.drops[0].id }, out)
  v = await act({ what: 'skip', drop: v.drops[1].id })
  assert.equal(v.drops[1].state, 'skipped')
  time = new Date('2027-03-20T09:00:00')
  assert.equal((await mine()).drops.at(-1).date, '2027-04-16')
  time = new Date('2027-03-10T09:00:00')
})
await test('made then delivered, in postcode order', async () => {
  sam = await h.staff()
  await order('Gift posy', '2027-03-12', { postcode: 'zz9 1aa' })
  const d = await bench('2027-03-12')
  assert.deepEqual(d.drops.map((x) => x.postcode), ['AB1 2CD', 'ZZ9 1AA'])
  await refused(409, `/api/drops/${d.drops[0].id}`, 'POST', { state: 'delivered' })
  await ok(`/api/drops/${d.drops[0].id}`, 'POST', { state: 'made' }, { cookie: sam })
  await ok(`/api/drops/${d.drops[0].id}`, 'POST', { state: 'delivered' }, { cookie: sam })
  assert.ok((await ok('/api/outbox')).some((m) => m.subject === 'Delivered'))
  assert.equal((await act({ what: 'stop' })).state, 'stopped')
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('flower_week', {})).content[0].text; assert.ok(t.includes('Gift posy') && !t.includes('Road')) })
await h.screens([['Arrangements', 'Bridal bouquet'], ['Admin', 'API keys'], ['Bench', 'bench points']], { start: '/?admin', publicPages: ['/?order=' + token] })
await h.done()
