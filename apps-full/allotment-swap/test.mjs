import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-07-10T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let A, B, O, sam
const out = { cookie: '' }
const me = (t) => ok('/api/public/me/' + t, 'GET', null, out)
const act = (t, body) => ok('/api/public/me/' + t, 'POST', body, out)

await test('approved before offering', async () => {
  A = (await ok('/api/public/join', 'POST', { name: 'Bea', plot: '1' }, out)).token
  B = (await ok('/api/public/join', 'POST', { name: 'Raj', plot: '2' }, out)).token
  await refused(403, '/api/public/me/' + A, 'POST', { what: 'offer', veg: 'x', qty: 1, where: 'y' }, out)
  sam = await h.staff()
  const g = (await ok('/api/board')).growers
  await refused(403, `/api/growers/${g[0].id}`, 'POST', {}, { cookie: sam })
  for (const x of g) await ok(`/api/growers/${x.id}`, 'POST', {})
  O = (await act(A, { what: 'offer', veg: 'Beans', qty: 5, where: 'shed', days: 3 })).offers[0].id
})
await test('claims never exceed the offer', async () => {
  await refused(400, '/api/public/me/' + A, 'POST', { what: 'claim', offer: O, qty: 1 }, out)
  await act(B, { what: 'claim', offer: O, qty: 2 })
  await refused(409, '/api/public/me/' + B, 'POST', { what: 'claim', offer: O, qty: 4 }, out)
  let o = (await act(B, { what: 'claim', offer: O, qty: 3 })).offers[0]
  assert.deepEqual([o.stage, o.left, o.claimed, o.claims.length], ['claimed', 0, 5, 0])
  o = (await me(A)).offers[0]
  o = (await act(A, { what: 'collected', offer: O, claim: o.claims[0].id })).offers[0]
  assert.equal(o.stage, 'collected')
  await refused(409, '/api/public/me/' + B, 'POST', { what: 'unclaim', offer: O }, out)
})
await test('veg goes over', async () => {
  await act(A, { what: 'offer', veg: 'Lettuce', qty: 2, where: 'shed', days: 1 })
  time = new Date('2027-07-12T10:00:00')
  assert.equal((await ok('/api/board')).offers.find((o) => o.what === 'Lettuce').stage, 'gone over')
  assert.ok(!(await me(B)).offers.some((o) => o.what === 'Lettuce'))
  assert.deepEqual((await ok('/api/board')).shared.map((x) => [x.what, x.n]), [['Beans', 5]])
})
await test('MCP', async () => { await act(A, { what: 'offer', veg: 'Chard', qty: 3, where: 'shed' }); const mcp = await h.mcp(); assert.ok((await mcp('surplus_on_offer', {})).content[0].text.includes('Chard')) })
await h.screens([['Growers', 'Plot holders'], ['Shared', 'compost heap'], ['Me⚙', 'home screen'], ['Board', 'Chard']], { publicPages: ['/?join', '/?g=' + B] })
await h.done()
