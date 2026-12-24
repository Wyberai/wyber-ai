import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, weekOf } from './app.mjs'

// A Wednesday.
const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let M, sam, token, O
const out = { cookie: '' }
const C = (name) => M.cakes.find((c) => c.name === name).id
const body = (cake, date, extra) => ({ cake: C(cake), date, flavour: 'Vanilla', name: 'N', email: 'n@example.test', ...extra })
const ask = async (cake, date, extra) => (await ok('/api/public/orders', 'POST', body(cake, date, extra), out)).token
const bakes = () => ok('/api/bakes')
const mine = () => ok('/api/public/order/' + token, 'GET', null, out)
const act = (b, cookie) => ok(`/api/orders/${O}`, 'POST', b, cookie ? { cookie } : {})

await test('notice and allergies are checked', async () => {
  M = await ok('/api/public/menu', 'GET', null, out)
  assert.equal(weekOf('2027-03-14'), '2027-03-08')
  await refused(409, '/api/public/orders', 'POST', body('Three tier', '2027-03-20'), out)
  await refused(409, '/api/public/orders', 'POST', body('Celebration sponge', '2027-04-02', { flavour: 'Coffee and walnut', avoid: 'Nuts' }), out)
  await refused(400, '/api/public/orders', 'POST', body('Celebration sponge', '2027-04-02', { delivery: true }), out)
})
await test('quote, accept, pay, hand over', async () => {
  sam = await h.staff()
  token = await ask('Celebration sponge', '2027-04-02')
  O = (await bakes()).orders[0].id
  await refused(409, `/api/orders/${O}`, 'POST', { what: 'paid', amount: 1 })
  await act({ what: 'quote', quote: 5001 }, sam)
  await refused(409, '/api/public/order/' + token, 'POST', { what: 'accept', quote: 4000 }, out)
  const v = await ok('/api/public/order/' + token, 'POST', { what: 'accept', quote: 5001 }, out)
  assert.deepEqual([v.state, v.deposit], ['confirmed', 2501])
  await refused(409, `/api/orders/${O}`, 'POST', { what: 'done' })
  await refused(409, `/api/orders/${O}`, 'POST', { what: 'paid', amount: 9000 })
  await act({ what: 'paid', amount: 5001 }, sam)
  await act({ what: 'done' }, sam)
  assert.equal((await mine()).state, 'done')
})
await test('eight a week', async () => {
  for (let i = 0; i < 7; i++) await ask('Brownie box', '2027-03-31')
  for (const o of (await bakes()).orders) await ok(`/api/orders/${o.id}`, 'POST', { what: 'quote', quote: 3200 })
  await refused(409, '/api/public/orders', 'POST', body('Brownie box', '2027-04-01'), out)
  assert.ok((await ok('/api/public/menu', 'GET', null, out)).full.includes('2027-03-29'))
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('bake_weeks', {})).content[0].text; assert.ok(t.includes('2027-03-29') && !t.includes('@')) })
await h.screens([['Bake list', 'Orders held'], ['Menu', 'Three tier'], ['Admin', 'API keys'], ['Requests', 'Brownie box']], { start: '/?admin', publicPages: ['/?cake=' + token] })
await h.done()
