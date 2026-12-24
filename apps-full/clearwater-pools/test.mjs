import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, flags } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, P
const out = { cookie: '' }
const round = () => ok('/api/round')
const act = (b) => ok(`/api/pools/${P}`, 'POST', b, { cookie: sam })
const good = { what: 'visit', chlorine: 2, ph: 7.4, alkalinity: 100 }
const mine = () => ok('/api/public/pool/' + token, 'GET', null, out)

await test('ranges differ for hot tubs', async () => {
  assert.deepEqual(flags('Home', { chlorine: 4, ph: 7.4, alkalinity: 100 }), ['chlorine high'])
  assert.deepEqual(flags('Hot tub', { chlorine: 4, ph: 7.0, alkalinity: 70 }), ['ph low', 'alkalinity low'])
})
await test('on the round for their weekday', async () => {
  token = (await ok('/api/public/pools', 'POST', { name: 'N', address: 'One', kind: 'Home', litres: 30000, about: 'a', phone: '1', email: 'n@example.test' }, out)).token
  sam = await h.staff()
  P = (await round()).pools[0].id
  await refused(409, `/api/pools/${P}`, 'POST', good)
  await act({ what: 'round', weekday: 5, every: 2, price: 4000 })
  assert.equal((await mine()).next, '2027-03-12')
})
await test('bad water needs a dose written down', async () => {
  time = new Date('2027-03-12T09:00:00')
  assert.equal((await round()).due.length, 1)
  await refused(400, `/api/pools/${P}`, 'POST', { ...good, chlorine: 0.2 })
  await refused(400, `/api/pools/${P}`, 'POST', { ...good, ph: '' })
  await act({ ...good, chlorine: 0.2, dosed: 'Chlorine 200g' })
  await refused(409, `/api/pools/${P}`, 'POST', good)
  const d = await round()
  assert.deepEqual([d.watch[0].flags, d.due.length, d.pools[0].next, d.pools[0].owing], [['chlorine low'], 0, '2027-03-26', 4000])
})
await test('a good reading clears the watch and payment', async () => {
  time = new Date('2027-03-26T09:00:00')
  await act(good)
  assert.equal((await round()).watch.length, 0)
  await ok(`/api/pools/${P}/paid`, 'POST', {}, { cookie: sam })
  await refused(409, `/api/pools/${P}/paid`, 'POST', {})
  const v = await mine()
  assert.equal(v.visits.length, 2)
  assert.equal(v.access, undefined)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('water_watch', {})).content[0].text; assert.ok(!t.includes('One')) })
await h.screens([['Pools', 'One'], ['Admin', 'API keys'], ['Today', 'All in range']], { start: '/?admin', publicPages: ['/?pool=' + token] })
await h.done()
