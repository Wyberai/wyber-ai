import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let p, token
const order = (date, qty, extra = {}) => ({ customer: 'C', email: 'c@example.test', date, items: [{ product: p, qty }], ...extra })
const sheet = (d = '2027-03-02') => ok('/api/day?date=' + d)

await test('orders respect the cut-off, and prices come from the server', async () => {
  p = (await ok('/api/public/menu', 'GET', null, out)).products.find((x) => x.name === 'Country sourdough').id
  await refused(409, '/api/public/order', 'POST', order('2027-03-01', 1), out)
  const r = await ok('/api/public/order', 'POST', order('2027-03-02', 3, { total: 1 }), out)
  assert.equal(r.total, 1950); token = r.token
  time = new Date('2027-03-01T16:00:00')
  await refused(409, '/api/public/order', 'POST', order('2027-03-02', 1), out)
  await refused(409, `/api/public/order/${token}/cancel`, 'POST', {}, out)
})
await test('the sheet scales the recipe from orders plus shop extra', async () => {
  await ok('/api/days/2027-03-02/extra', 'POST', { product: p, extra: 2 })
  const s = await sheet()
  assert.equal(s.rows[0].total, 5)
  assert.deepEqual(s.ingredients[0], ['Strong flour', 2500])
})
await test('batches move in order and short bakes are flagged', async () => {
  const go = (extra) => ok('/api/days/2027-03-02/advance', 'POST', { product: p, ...extra })
  await go(); await refused(409, '/api/days/2027-03-02/extra', 'POST', { product: p, extra: 9 })
  await go(); await go({ made: 2 })
  await refused(409, '/api/days/2027-03-02/advance', 'POST', { product: p })
  assert.deepEqual((await sheet()).short, [{ name: 'Country sourdough', short: 1 }])
})
await test('a recipe needs allergens', async () => {
  await refused(400, '/api/products', 'POST', { name: 'Bun', price: 100, per: 10, allergens: '', recipe: [['Flour', 100]] })
  await ok('/api/products', 'POST', { name: 'Bun', price: 100, per: 10, allergens: 'wheat', recipe: [['Flour', 100]] })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.match((await mcp('bake_sheet', { date: '2027-03-02' })).content[0].text, /Strong flour/) })
await h.screens([['Orders', 'New order'], ['Settings', 'Webhooks'], ['Bake', 'Weigh out']], { publicPages: ['/?shop', '/?order=' + token] })
await h.done()
