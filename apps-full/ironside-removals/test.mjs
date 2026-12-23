import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, estimate } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let token, sam, M
const out = { cookie: '' }
const body = (items, extra) => ({ items, date: '2027-03-20', name: 'Jo', phone: '1', email: 'jo@example.test', from: 'A', to: 'B', miles: 10, floors: 2, ...extra })
const quote = async (items, extra) => (await ok('/api/public/moves', 'POST', body(items, extra), out)).token
const mine = () => ok('/api/public/move/' + token, 'GET', null, out)
const act = (b) => ok('/api/public/move/' + token, 'POST', b, out)

await test('volume sets vans, crew and price', async () => {
  const r = { base: 18000, metre: 1400, mile: 150 }
  const a = estimate({ items: { Sofa: 2, Nonsense: 5 }, miles: 10, floors: 2 }, r)
  assert.deepEqual([a.volume, a.vans, a.crew, a.price], [3.6, 1, 2, 27540])
  assert.equal(estimate({ items: { Sofa: 2 }, miles: 10, floors: 2, lift: true }, r).price, 24540)
  const big = estimate({ items: { Sofa: 15, Piano: 1 } }, r)
  assert.deepEqual([big.vans, big.crew], [2, 4])
  await refused(400, '/api/public/moves', 'POST', body({}), out)
})
await test('vans run out on a day', async () => {
  token = await quote({ Sofa: 2 })
  const big = await quote({ Sofa: 25 })
  await act({ what: 'accept' })
  await refused(409, '/api/public/move/' + big, 'POST', { what: 'accept' }, out)
  assert.equal((await ok('/api/public/move/' + big, 'GET', null, out)).free, false)
})
await test('condition signed at both ends', async () => {
  sam = await h.staff()
  M = (await ok('/api/yard')).moves.find((m) => m.state === 'booked').id
  await ok(`/api/moves/${M}/note`, 'POST', { end: 'Collect', item: 'Sofa', condition: 'Clean' }, { cookie: sam })
  await refused(409, '/api/public/move/' + token, 'POST', { what: 'sign', end: 'Collect', name: 'Jo' }, out)
  time = new Date('2027-03-20T09:00:00')
  await refused(409, '/api/public/move/' + token, 'POST', { what: 'sign', end: 'Deliver', name: 'Jo' }, out)
  await act({ what: 'sign', end: 'Collect', name: 'Jo' })
  await refused(409, `/api/moves/${M}/note`, 'POST', { end: 'Collect', item: 'x', condition: 'y' })
  await refused(409, `/api/moves/${M}/finish`, 'POST', {})
  await ok(`/api/moves/${M}/note`, 'POST', { end: 'Deliver', item: 'Sofa', condition: 'Clean' }, { cookie: sam })
  await act({ what: 'sign', end: 'Deliver', name: 'Jo' })
  await ok(`/api/moves/${M}/finish`, 'POST', {}, { cookie: sam })
  assert.equal((await mine()).state, 'done')
})
await test('cancel and MCP', async () => {
  time = new Date('2027-03-10T09:00:00')
  const t = await quote({ Chair: 4 }, { date: '2027-03-25' })
  assert.equal((await ok('/api/public/move/' + t, 'POST', { what: 'cancel' }, out)).state, 'cancelled')
  const mcp = await h.mcp()
  assert.ok(!(await mcp('van_diary', {})).content[0].text.includes('Jo'))
})
await h.screens([['Rates', 'Per cubic metre'], ['Admin', 'API keys'], ['Diary', 'Jo']], { start: '/?admin', publicPages: ['/?move=' + token] })
await h.done()
