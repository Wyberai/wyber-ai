import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, split, settle } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let T, a, b, c, token
const t = async () => (await ok('/api/trips')).trips[0]
const view = () => ok('/api/public/mate/' + token, 'GET', null, { cookie: '' })

await test('pennies and fewest payments', () => {
  assert.deepEqual(split(1000, { a: 1, b: 1, c: 1 }), { a: 334, b: 333, c: 333 })
  assert.deepEqual(split(900, { a: 2, b: 1, c: 0 }), { a: 600, b: 300 })
  assert.deepEqual(settle({ a: 500, b: -200, c: -300 }), [{ from: 'c', to: 'a', cents: 300 }, { from: 'b', to: 'a', cents: 200 }])
})
await test('costs and balances', async () => {
  await refused(400, '/api/trips', 'POST', { name: 'x', mates: ['A'] })
  await ok('/api/trips', 'POST', { name: 'Coast', mates: ['Ann', 'Bo', 'Cy'] })
  const v = await t()
  T = v.id; [a, b, c] = v.mates.map((m) => m.id); token = v.mates[1].token
  await refused(400, `/api/trips/${T}/costs`, 'POST', { what: 'x', cents: 100, paid_by: a, shares: {} })
  await ok(`/api/trips/${T}/costs`, 'POST', { what: 'Room', cents: 9000, paid_by: a, shares: { [a]: 1, [b]: 1, [c]: 1 } })
  assert.deepEqual([(await t()).balance[a], (await t()).balance[b]], [6000, -3000])
})
await test('mates agree or question their part', async () => {
  const cost = (await view()).costs[0]
  await ok('/api/public/mate/' + token, 'POST', { cost: cost.id, query: 'I left early' }, { cookie: '' })
  assert.ok((await t()).costs[0].query.startsWith('Bo:'))
  await ok('/api/public/mate/' + token, 'POST', { cost: cost.id }, { cookie: '' })
  assert.equal((await view()).costs[0].agreed, true)
})
await test('paying settles the trip', async () => {
  await refused(409, `/api/trips/${T}/pay`, 'POST', { from: a, to: b, cents: 100 })
  await refused(400, `/api/trips/${T}/pay`, 'POST', { from: b, to: a, cents: 5000 })
  for (const from of [b, c]) await ok(`/api/trips/${T}/pay`, 'POST', { from, to: a, cents: 3000 })
  const v = await t()
  assert.deepEqual([v.transfers.length, v.costs[0].stage], [0, 'settled'])
  await refused(409, `/api/costs/${v.costs[0].id}`, 'DELETE')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('who_owes_whom', {})).content[0].text.includes('Coast')) })
await h.screens([['Trips', 'New trip'], ['Me⚙', 'home screen'], ['Trip', 'Everyone is square']], { publicPages: ['/?mate=' + token] })
await h.done()
