import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-06-01T08:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let two, green, token
const menu = (d = '2027-06-01') => ok('/api/public/menu?date=' + d, 'GET', null, out)
const order = (extra, status) => { const body = { hamper: two, date: '2027-06-01', slot: '12:00', qty: 1, name: 'N', email: 'n@example.test', ...extra }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }
const item = async (name) => (await ok('/api/kitchen')).pantry.find((p) => p.name === name)

await test('the scarcest ingredient decides how many can be packed', async () => {
  const m = await menu()
  two = m.hampers.find((x) => x.name === 'Park for two').id; green = m.hampers.find((x) => x.name === 'Green blanket').id
  assert.equal(m.hampers.find((x) => x.id === two).left, 12)
  assert.ok(m.hampers.find((x) => x.id === two).allergens.includes('gluten'))
  token = (await order({ qty: 10 })).token
  assert.equal((await menu()).hampers.find((x) => x.id === two).left, 2)
  await order({ qty: 3 }, 409)
  assert.equal((await item('Cheese wedge')).needed, 20)
})
await test('same-day closes; seasonal dates hold', async () => {
  time = new Date('2027-06-01T10:00:00')
  await order({ hamper: green }, 409)
  await order({ hamper: green, date: '2027-06-02' })
  assert.ok((await menu('2027-06-02')).hampers.some((x) => x.seasonal))
  await ok('/api/hampers', 'POST', { name: 'Winter', about: 'a', feeds: 2, price: 1000, recipe: '1 Baguette', from_date: '2027-12-01', to_date: '2027-12-31' })
  assert.ok(!(await menu('2027-06-02')).hampers.some((x) => x.name === 'Winter'))
  await refused(400, '/api/hampers', 'POST', { name: 'Bad', about: 'a', feeds: 1, price: 1, recipe: '2 Caviar' })
})
await test('a short delivery says how many are short', async () => {
  const p = await item('Cheese wedge')
  assert.equal((await ok('/api/stock', 'POST', { date: '2027-06-01', item: p.id, qty: 18 })).short, 2)
  assert.equal((await menu('2027-06-02')).hampers.find((x) => x.id === two).left, 11)
})
await test('pack, pay, collect', async () => {
  await refused(409, `/api/public/order/${token}/cancel`, 'POST', {}, out)
  const o = (await ok('/api/kitchen')).orders[0]
  await ok(`/api/orders/${o.id}/next`, 'POST', {})
  await refused(409, `/api/orders/${o.id}/next`, 'POST', {})
  await ok(`/api/orders/${o.id}/paid`, 'POST', {})
  await ok(`/api/orders/${o.id}/next`, 'POST', {})
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('shopping', { date: '2027-06-01' })).content[0].text.includes('example.test')) })
await h.screens([['Pantry', 'Can still pack'], ['Settings', 'Webhooks'], ['Packing', 'PP101']], { publicPages: ['/?menu', '/?order=' + token] })
await h.done()
