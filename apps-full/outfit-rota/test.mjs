import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T07:00:00') })
const { test, ok, refused } = h
await h.owner()
let S, T, A, B, sam
const data = (cookie) => ok('/api/wardrobe', 'GET', null, cookie ? { cookie } : {})

await test('pieces and outfits', async () => {
  await refused(400, '/api/items', 'POST', { name: 'x', kind: 'hat' })
  await refused(400, '/api/items', 'POST', { name: 'x', kind: 'top', photo: 'data:image/svg+xml;base64,aa' })
  await ok('/api/items', 'POST', { name: 'Shirt', kind: 'top', wash_after: 1 })
  await ok('/api/items', 'POST', { name: 'Jeans', kind: 'bottom' })
  const d = await data()
  S = d.items.find((i) => i.name === 'Shirt').id; T = d.items.find((i) => i.name === 'Jeans').id
  await ok('/api/outfits', 'POST', { name: 'A', items: [S, T] })
  await ok('/api/outfits', 'POST', { name: 'B', items: [T], weather: 'warm' })
  ;[A, B] = (await data()).outfits.map((o) => o.id)
})
await test('filling the week never repeats, and suits the weather', async () => {
  await ok('/api/fill', 'POST', { weather: 'cold' })
  assert.deepEqual((await data()).week.map((d) => d.outfit?.name ?? null).slice(0, 3), ['A', null, null])
  await ok('/api/fill', 'POST', { weather: 'warm' })
  assert.deepEqual((await data()).week.map((d) => d.outfit?.name ?? null).slice(0, 3), ['A', 'B', null])
  await refused(409, '/api/fill', 'POST', {})
})
await test('wearing dirties, washing cleans', async () => {
  await refused(400, '/api/wear', 'POST', { date: '2027-03-11' })
  await ok('/api/wear', 'POST', { date: '2027-03-10' })
  await refused(409, '/api/wear', 'POST', { date: '2027-03-10' })
  let d = await data()
  assert.deepEqual([d.items.find((i) => i.id === S).dirty, d.outfits[0].ready, d.outfits[0].stage, d.items.find((i) => i.id === T).lastWorn], [true, false, 'worn', '2027-03-10'])
  await ok('/api/plan', 'POST', { date: '2027-03-11' })
  await ok('/api/wash', 'POST', {})
  d = await data()
  assert.equal(d.outfits[0].ready, true)
  assert.equal(d.week[1].outfit, null)
})
await test('wardrobes are private', async () => {
  sam = await h.staff()
  assert.equal((await data(sam)).items.length, 0)
  await refused(404, '/api/outfits', 'POST', { name: 'x', items: [S] }, { cookie: sam })
  await refused(404, '/api/outfits/' + A, 'DELETE', null, { cookie: sam })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('this_week_outfits', {})).content[0].text.includes('Jeans')) })
await h.screens([['Clothes', 'Add a piece'], ['Outfits', 'Make an outfit'], ['Me⚙', 'home screen'], ['Week', 'Fill the gaps']])
await h.done()
