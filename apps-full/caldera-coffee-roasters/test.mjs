import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, greenFor, nextMonday } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let S, sam, token
const out = { cookie: '' }
const start = async (name, c, bags) => (await ok('/api/public/supplies', 'POST', { coffee: S.coffees[c].id, bags, kind: 'Home', every: 'Fortnightly', name, address: 'A', email: `${name}@example.test` }, out)).token
const act = (t, b) => ok('/api/public/supply/' + t, 'POST', b, out)
const see = () => ok('/api/public/supply/' + token, 'GET', null, out)
const roast = () => ok('/api/roast')

await test('first roast is next Monday', async () => {
  assert.deepEqual([nextMonday('2027-03-10'), nextMonday('2027-03-15'), greenFor(4)], ['2027-03-15', '2027-03-22', 1177])
  S = await ok('/api/public/roastery', 'GET', null, out)
  token = await start('a', 0, 2)
  assert.equal((await see()).next, '2027-03-15')
})
await test('skip, pause and resume', async () => {
  assert.equal((await act(token, { what: 'skip' })).next, '2027-03-29')
  await act(token, { what: 'pause' })
  await refused(409, '/api/public/supply/' + token, 'POST', { what: 'skip' }, out)
  assert.equal((await act(token, { what: 'resume' })).next, '2027-03-29')
  const b = await start('b', 0, 100)
  await act(b, { what: 'change', coffee: S.coffees[1].id, bags: 40, every: 'Weekly' })
})
await test('roast only on Monday, only with stock', async () => {
  sam = await h.staff()
  await refused(409, '/api/roast', 'POST', {})
  time = new Date('2027-03-15T07:00:00')
  const line = (await roast()).sheet[1]
  assert.deepEqual([line.bags, line.short], [40, true])
  await refused(409, '/api/roast', 'POST', {})
  await ok(`/api/coffees/${line.coffee}/green`, 'POST', { kg: 5 }, { cookie: sam })
  assert.equal((await ok('/api/roast', 'POST', {}, { cookie: sam })).parcels, 1)
  await refused(409, '/api/roast', 'POST', {})
})
await test('parcels and next dates', async () => {
  time = new Date('2027-03-29T07:00:00')
  await ok(`/api/coffees/${S.coffees[1].id}/green`, 'POST', { kg: 20 })
  assert.equal((await ok('/api/roast', 'POST', {})).parcels, 2)
  const v = await see()
  assert.deepEqual([v.next, v.parcels[0].total], ['2027-04-12', 1700])
  const p = (await roast()).parcels[0]
  await ok(`/api/parcels/${p.id}`, 'POST', { what: 'sent' }, { cookie: sam })
  await refused(409, `/api/parcels/${p.id}`, 'POST', { what: 'sent' })
  await refused(400, `/api/parcels/${p.id}`, 'POST', { what: 'total' })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('roast_sheet', {})).content[0].text; assert.ok(t.includes('House blend') && !t.includes('@')) })
await h.screens([['Post', 'Parcels'], ['Customers', 'every 14 days'], ['Admin', 'API keys'], ['Roast', 'House blend']], { start: '/?admin', publicPages: ['/?supply=' + token] })
await h.done()
