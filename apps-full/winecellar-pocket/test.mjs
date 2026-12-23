import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T19:00:00') })
const { test, ok, refused } = h
await h.owner()
let A
const cellar = () => ok('/api/cellar')
const add = (name, extra) => ok('/api/wines', 'POST', { name, colour: 'red', from: 2025, to: 2030, count: 2, price: 1000, goes: '', ...extra })

await test('windows decide ready or resting', async () => {
  await refused(400, '/api/wines', 'POST', { name: 'x', colour: 'blue' })
  await refused(400, '/api/wines', 'POST', { name: 'x', colour: 'red', from: 2030, to: 2029 })
  await add('Later', { from: 2029 })
  await add('Soon', { to: 2027, goes: 'lamb' })
  await add('Fine', { goes: 'lamb, stew', colour: 'white' })
  const d = await cellar()
  const by = Object.fromEntries(d.wines.map((w) => [w.name, w]))
  A = by.Soon.id
  assert.deepEqual([by.Later.stage, by.Soon.stage, by.Soon.urgent, d.totals.bottles, d.totals.ready, d.totals.value], ['resting', 'ready', true, 6, 4, 6000])
})
await test('picks suit the meal and the deadline', async () => {
  assert.deepEqual((await ok('/api/pick?meal=roast+lamb')).picks.map((w) => w.name), ['Soon', 'Fine'])
  assert.deepEqual((await ok('/api/pick?meal=lamb+stew')).picks[0].name, 'Fine')
  assert.deepEqual((await ok('/api/pick?colour=white')).picks.map((w) => w.name), ['Fine'])
})
await test('opening counts down and keeps a note', async () => {
  await ok(`/api/wines/${A}/open`, 'POST', { score: 8, words: 'Good' })
  await ok(`/api/wines/${A}/open`, 'POST', {})
  await refused(409, `/api/wines/${A}/open`, 'POST', {})
  await refused(409, `/api/wines/${A}`, 'DELETE')
  await refused(400, `/api/wines/${A}/more`, 'POST', { count: -1 })
  const d = await cellar()
  assert.deepEqual([d.wines.find((w) => w.id === A).stage, d.log.length, d.log[1].score], ['opened', 2, 8])
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('what_to_open', { meal: 'stew' })).content[0].text.includes('Fine')) })
await h.screens([['Cellar', 'Add bottles'], ['Notes', 'Good'], ['Me⚙', 'home screen'], ['Tonight', 'Fine']])
await h.done()
