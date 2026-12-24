import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, O, serial
const out = { cookie: '' }
const body = (extra) => ({ name: 'Ann', item: 'Weekend holdall', colour: 'Tan', address: 'a', email: 'a@example.test', ...extra })
const order = async (extra) => (await ok('/api/public/orders', 'POST', body(extra), out)).token
const bench = () => ok('/api/bench')
const act = (what, oid = O) => ok(`/api/orders/${oid}`, 'POST', { what }, { cookie: sam })
const no = (what) => refused(409, `/api/orders/${O}`, 'POST', { what })
const see = (t = token) => ok('/api/public/order/' + t, 'GET', null, out)

await test('leather promised once', async () => {
  token = await order({ initials: 'al' })
  assert.deepEqual([(await see()).initials, (await see()).price, (await see()).eta], ['AL', 42800, '2027-03-16'])
  const second = await order()
  await refused(409, '/api/public/orders', 'POST', body(), out)
  await refused(400, '/api/public/orders', 'POST', body({ item: 'Belt', colour: 'Black', initials: '12' }), out)
  assert.equal((await see(second)).eta, '2027-03-22')
})
await test('paid before cutting, numbered once cut', async () => {
  sam = await h.staff()
  O = (await bench()).orders[0].id
  await no('cut')
  await act('paid')
  await act('cut')
  serial = (await see()).serial
  assert.equal(serial, 'SL-101')
  assert.equal((await bench()).hides.find((x) => x.colour === 'Tan').area, 60)
  await no('cancel')
  await refused(404, '/api/public/repair', 'POST', { serial, problem: 'p' }, out)
  await act('sent')
})
await test('restitching against the number', async () => {
  await ok('/api/public/repair', 'POST', { serial: 'sl-101', problem: 'Strap stitch' }, out)
  await refused(409, '/api/public/repair', 'POST', { serial, problem: 'p' }, out)
  const r = (await bench()).repairs[0]
  await ok(`/api/repairs/${r.id}`, 'POST', {}, { cookie: sam })
  await ok(`/api/repairs/${r.id}`, 'POST', {}, { cookie: sam })
  assert.equal((await see()).repairs[0].state, 'returned')
  await ok('/api/public/repair', 'POST', { serial, problem: 'Again' }, out)
})
await test('hides arriving open orders again', async () => {
  await ok('/api/hides', 'POST', { colour: 'Tan', area: 60 }, { cookie: sam })
  token = await order({ name: 'Zed' })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('what_can_be_made', {})).content[0].text; assert.ok(t.includes('Satchel') && !t.includes('Zed')) })
await h.screens([['Repairs', 'Again'], ['Hides', 'not promised'], ['Admin', 'API keys'], ['Queue', 'Zed']], { start: '/?admin', publicPages: ['/?order=' + token] })
await h.done()
