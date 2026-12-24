import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build)
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
let base, pie
const make = async (name, portions) => (await ok('/api/recipes', 'POST', { name, portions })).id
const part = (rid, body) => ok(`/api/recipes/${rid}/parts`, 'POST', body)
const get = (rid) => ok('/api/recipes/' + rid)

await test('cost allows for waste', async () => {
  base = await make('Leek base', 4)
  await part(base, { ingredientId: 'leek', qty: 700 })
  assert.equal((await get(base)).batchCost, 300)
})
await test('sub-recipes carry cost and allergens', async () => {
  pie = await make('Pie', 2)
  await part(pie, { subId: base, qty: 2 }); await part(pie, { ingredientId: 'butter', qty: 100 })
  const r = await get(pie)
  assert.equal(r.batchCost, 230); assert.deepEqual(r.allergens, ['milk'])
  await refused(409, `/api/recipes/${base}/parts`, 'POST', { subId: pie, qty: 1 })
  assert.equal((await get(base)).lines.length, 1)
})
await test('margin is after tax, with a price that would hit target', async () => {
  await ok('/api/recipes/' + pie, 'PATCH', { price: 440 })
  const r = await get(pie)
  assert.ok(Math.abs(r.margin - 71.25) < 0.1); assert.equal(r.under, false); assert.equal(r.suggested, 430)
})
await test('only the head chef puts a priced dish on the menu', async () => {
  await refused(403, `/api/recipes/${pie}/stage`, 'POST', { stage: 'on menu' }, as)
  await refused(409, `/api/recipes/${base}/stage`, 'POST', { stage: 'on menu' })
  await ok(`/api/recipes/${pie}/stage`, 'POST', { stage: 'on menu' })
})
await test('a price rise flags dishes that fall below target', async () => {
  await refused(403, '/api/ingredients/leek/price', 'POST', { price: 9000 }, as)
  assert.deepEqual((await ok('/api/ingredients/leek/price', 'POST', { price: 9000 })).nowUnder, ['Pie'])
})
await test('allergen sheet is public and shows only the menu', async () => {
  const a = await ok('/api/public/allergens', 'GET', null, { cookie: '' })
  assert.deepEqual(a.dishes, [{ name: 'Pie', allergens: ['milk'] }])
  await refused(400, '/api/ingredients', 'POST', { name: 'x', unit: 'g', packSize: 1, packPrice: 1, allergens: 'joy' })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('dishes', {})).isError) })
await h.screens([['Store cupboard', 'Flour'], ['Settings', 'Webhooks'], ['Dishes', 'Pie']], { publicPages: ['/?allergens'] })
await h.done()
