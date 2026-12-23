import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, parse } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let A, B
const box = () => ok('/api/box')
const save = (name, serves, ingredients) => ok('/api/recipes', 'POST', { name, serves, minutes: 20, ingredients, steps: 'One\nTwo' })

await test('reading ingredient lines', () => {
  assert.deepEqual(parse('200 g Flour'), { qty: 200, unit: 'g', item: 'flour' })
  assert.deepEqual(parse('1/2 tsp salt'), { qty: 0.5, unit: 'tsp', item: 'salt' })
  assert.deepEqual(parse('2 eggs'), { qty: 2, unit: '', item: 'eggs' })
  assert.deepEqual(parse('Basil'), { qty: null, unit: '', item: 'basil' })
})
await test('scaled to who is eating', async () => {
  A = (await save('Pancakes', 4, ['200 g flour', '2 eggs'])).id
  B = (await save('Pasta', 2, ['100 g flour', '1 eggs', 'Basil'])).id
  await refused(400, '/api/recipes', 'POST', { name: 'x', serves: 1, minutes: 1, ingredients: '', steps: 'a' })
  assert.deepEqual((await box()).recipes.find((r) => r.id === A).scaled, ['100 g flour', '1 eggs'])
})
await test('one merged shopping list', async () => {
  await ok(`/api/recipes/${A}/pick`, 'POST', { serves: 4 })
  await ok(`/api/recipes/${B}/pick`, 'POST', { serves: 2 })
  await ok('/api/shopping/extra', 'POST', { name: 'Milk' })
  const list = (await box()).shopping
  assert.deepEqual(list.map((x) => x.label), ['3 eggs', '300 g flour', 'basil', 'milk'])
  await ok('/api/shopping/tick', 'POST', { key: 'extra|milk' })
  await ok('/api/shopping/tick', 'POST', { key: 'g|flour' })
  await ok('/api/shopping/clear', 'POST', {})
  assert.equal((await box()).shopping.length, 3)
})
await test('cooking takes it off the list', async () => {
  await ok(`/api/recipes/${A}/cooked`, 'POST', {})
  const d = await box()
  const r = d.recipes.find((x) => x.id === A)
  assert.deepEqual([r.stage, r.times, r.cooked, d.shopping.length], ['cooked', 1, '2027-03-10', 3])
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('search_recipes', { query: 'basil' })).content[0].text.includes('Pasta')) })
await h.screens([['Shop', 'Shopping'], ['Me⚙', 'home screen'], ['Box', 'Pancakes']])
await h.done()
