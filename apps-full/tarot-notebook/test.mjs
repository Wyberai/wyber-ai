import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, deal, DECK } from './app.mjs'

let time = new Date('2027-03-10T21:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let D, sam
const book = (cookie) => ok('/api/book', 'GET', null, cookie ? { cookie } : {})

await test('a whole deck, no card twice', async () => {
  assert.equal(new Set(DECK.map((c) => c.name)).size, 78)
  assert.equal(new Set(deal(78).map((c) => c.name)).size, 78)
})
await test('draw, ponder, look back later', async () => {
  await refused(400, '/api/draws', 'POST', { spread: 'celtic' })
  const r = await ok('/api/draws', 'POST', { spread: 'three', question: 'Work' })
  D = r.id
  assert.deepEqual([r.cards.length, r.cards[1].position], [3, 'Now'])
  assert.equal((await book()).draws[0].stage, 'drawn')
  await ok('/api/draws/' + D, 'POST', { note: 'secret thought' })
  assert.equal((await book()).draws[0].stage, 'pondering')
  await refused(400, '/api/draws/' + D, 'POST', { later: 'too soon' })
  time = new Date('2027-03-17T21:00:00')
  await ok('/api/draws/' + D, 'POST', { later: 'It settled.' })
  const d = (await book()).draws[0]
  assert.deepEqual([d.stage, d.note], ['reflected', 'secret thought'])
})
await test('notebooks are private; MCP gives no writing', async () => {
  sam = await h.staff()
  assert.equal((await book(sam)).draws.length, 0)
  await refused(404, '/api/draws/' + D, 'DELETE', null, { cookie: sam })
  const mcp = await h.mcp()
  const t = (await mcp('card_patterns', {})).content[0].text
  assert.ok(t.includes('suits') && !t.includes('secret'))
  assert.equal((await ok('/api/export')).rows.length, 2)
})
await h.screens([['Notebook', 'Download my notebook'], ['Patterns', 'What keeps appearing'], ['Me⚙', 'home screen'], ['Draw', 'A new draw']])
await h.done()
