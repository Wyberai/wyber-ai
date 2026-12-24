import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T12:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let P, Mia, Raj
const table = (who = '') => ok('/api/table?who=' + who)
const dish = (name, contains, traces = []) => ok(`/api/places/${P}/dishes`, 'POST', { name, contains, traces })

await test('people and what they avoid', async () => {
  await refused(400, '/api/eaters', 'POST', { name: 'x', avoids: ['gravel'] })
  await ok('/api/eaters', 'POST', { name: 'Mia', avoids: ['peanuts', 'sesame'] })
  await ok('/api/eaters', 'POST', { name: 'Raj', avoids: ['milk'] })
  ;[Mia, Raj] = (await table()).eaters.map((e) => e.id)
})
await test('verdicts follow who is coming', async () => {
  await ok('/api/places', 'POST', { name: 'Bay', town: 'Whitby' })
  P = (await table()).places[0].id
  await refused(409, `/api/places/${P}/visit`, 'POST', {})
  await dish('Hake', ['fish'])
  await dish('Bread', ['gluten'], ['sesame'])
  await dish('Mash', ['milk'])
  const by = async (who) => Object.fromEntries((await table(who)).places[0].dishes.map((d) => [d.name, d.verdict]))
  assert.deepEqual(await by(''), { Bread: 'ask', Hake: 'clear', Mash: 'no' })
  assert.deepEqual(await by(Mia), { Bread: 'ask', Hake: 'clear', Mash: 'clear' })
  assert.deepEqual(await by(Raj), { Bread: 'clear', Hake: 'clear', Mash: 'no' })
  assert.deepEqual((await table(Raj)).card, [{ name: 'Raj', avoids: ['milk'] }])
})
await test('a dish is updated, and answers go stale', async () => {
  await dish('Hake', ['fish', 'milk'])
  assert.equal((await table(Raj)).places[0].clear, 1)
  await ok(`/api/places/${P}/visit`, 'POST', { note: 'Careful staff' })
  time = new Date('2027-12-01T12:00:00')
  const p = (await table()).places[0]
  assert.deepEqual([p.stage, p.stale, p.dishes.length], ['visited', true, 3])
  time = new Date('2027-03-10T12:00:00')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('where_can_we_eat', { names: ['mia'] })).content[0].text.includes('Mash')) })
await h.screens([['Card', 'TELL THE CHEF'], ['People', 'Add or change a person'], ['Me⚙', 'home screen'], ['Eat', 'Bay']])
await h.done()
