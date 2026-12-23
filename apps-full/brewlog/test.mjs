import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, abv } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let n
const post = (what, body) => ok(`/api/batches/${n}/${what}`, 'POST', body ?? {})
const no = (status, what, body) => refused(status, `/api/batches/${n}/${what}`, 'POST', body ?? {})
const stock = async (s) => (await ok('/api/brewery')).stock.find((x) => x.id === s).grams
const plan = async (litres) => (await ok('/api/batches', 'POST', { recipe: 'larch', date: '2027-03-01', litres })).number

await test('ABV from gravities', async () => { assert.equal(abv(1046, 1010), 4.7); assert.equal(abv(1046, null), null) })
await test('mashing draws stock once, or not at all', async () => {
  n = await plan(4000)
  await no(409, 'mash')
  assert.equal(await stock('pale'), 200000)
  n = await plan(400)
  await post('mash'); await no(409, 'mash')
  assert.equal(await stock('pale'), 120000)
})
await test('a tank holds one batch that fits', async () => {
  await post('ferment', { tank: 'FV1', og: 1047 })
  const first = n
  n = await plan(200); await post('mash')
  await no(409, 'ferment', { tank: 'FV1', og: 1040 })
  n = first
})
await test('conditioning needs stable readings a day apart', async () => {
  await post('reading', { gravity: 1011 })
  await post('reading', { gravity: 1011 })
  await no(409, 'condition')
  time = new Date('2027-03-03T09:00:00')
  await post('reading', { gravity: 1010 })
  await post('condition')
  assert.equal((await ok('/api/batches/' + n)).abv, 4.9)
})
await test('kegs: filled from empty, out and back', async () => {
  await ok('/api/kegs', 'POST', { count: 2 })
  await no(404, 'package', { kegs: 'K001, K999' })
  assert.equal((await ok('/api/kegs'))[0].at, 'empty')
  await post('package', { kegs: 'k001' })
  await ok('/api/kegs/K001/move', 'POST', { to: 'The Fox' })
  await refused(409, '/api/kegs/K002/move', 'POST', { to: 'The Fox' })
  await ok('/api/kegs/K001/move', 'POST', { to: 'empty' })
  assert.equal((await ok('/api/kegs'))[0].beer, null)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.match((await mcp('batches', {})).content[0].text, /Larch/) })
await h.screens([['Stock', 'Pale malt'], ['Kegs', 'K001'], ['Settings', 'Webhooks'], ['Cellar', 'Larch Pale']])
await h.done()
