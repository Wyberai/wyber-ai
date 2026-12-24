import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const kitchen = () => ok('/api/kitchen')
const of = async (name) => (await kitchen()).food.find((f) => f.name === name)
const add = (name, extra = {}) => ok('/api/food', 'POST', { name, ...extra })

await test('dates estimated when not given, soonest first', async () => {
  await add('Chicken breast', { cost: 400 })
  await add('Milk', { cost: 140 })
  await add('Peas', { where_: 'Freezer' })
  await add('Mystery pot')
  const d = await kitchen()
  assert.deepEqual([d.food.map((f) => f.days), d.food[0].stage, (await of('Milk')).stage], [[2, 5, 7, 90], 'use soon', 'fresh'])
})
await test('freezing restarts the clock', async () => {
  const c = await of('Chicken breast')
  await ok(`/api/food/${c.id}/freeze`, 'POST', {})
  await refused(409, `/api/food/${c.id}/freeze`, 'POST', {})
  assert.equal((await of('Chicken breast')).days, 90)
})
await test('eaten or binned, and onto the list', async () => {
  const milk = await of('Milk'), pot = await of('Mystery pot')
  await refused(400, `/api/food/${milk.id}/gone`, 'POST', { how: 'lost' })
  await ok(`/api/food/${milk.id}/gone`, 'POST', { how: 'binned', again: true })
  await refused(404, `/api/food/${milk.id}/gone`, 'POST', { how: 'eaten' })
  await ok(`/api/food/${pot.id}/gone`, 'POST', { how: 'eaten' })
  let d = await kitchen()
  assert.deepEqual([d.waste.saved, d.waste.lost, d.waste.worst[0].name, d.shopping[0].name], [50, 140, 'milk', 'milk'])
  await add('Milk')
  d = await kitchen()
  assert.equal(d.shopping.length, 0)
})
await test('MCP', async () => { const mcp = await h.mcp(); await mcp('add_to_shopping', { name: 'Eggs' }); assert.ok((await mcp('eat_first', {})).content[0].text.includes('Milk')); assert.equal((await kitchen()).shopping[0].name, 'eggs') })
await h.screens([['Add', 'Put something in'], ['Shop', 'Shopping list'], ['Waste', 'Binned most'], ['Me⚙', 'home screen'], ['Eat first', 'Milk']])
await h.done()
