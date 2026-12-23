import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let W
const overview = (cookie) => ok('/api/overview', 'GET', null, cookie ? { cookie } : {})
const answer = (right, status) => (status ? refused(status, `/api/words/${W}/answer`, 'POST', { right }) : ok(`/api/words/${W}/answer`, 'POST', { right }))
const day = (d) => { time = new Date(`2027-03-${String(d).padStart(2, '0')}T09:00:00`) }

await test('ten new a day, no duplicates', async () => {
  const words = Array.from({ length: 12 }, (_, i) => ({ word: 'w' + i, meaning: 'm' }))
  assert.equal((await ok('/api/words', 'POST', { list: 'L', words })).added, 12)
  assert.equal((await ok('/api/words', 'POST', { list: 'L', words })).added, 0)
  const d = await overview()
  assert.equal(d.queue.length, 10)
  W = d.queue[0].id
})
await test('wrong comes back today, right comes back later', async () => {
  assert.equal((await answer(false)).due, '2027-03-01')
  assert.equal((await answer(true)).due, '2027-03-02')
  await answer(true, 409)
  assert.equal((await overview()).queue.length, 9)
})
await test('gaps widen until learned', async () => {
  for (const [d, due] of [[2, '2027-03-04'], [4, '2027-03-08'], [8, '2027-03-17'], [17, '2027-04-07']]) { day(d); assert.equal((await answer(true)).due, due) }
  time = new Date('2027-04-07T09:00:00')
  assert.equal((await answer(true)).stage, 'learned')
  assert.equal((await overview()).stats.learned, 1)
  await answer(true, 409)
})
await test('private to each person', async () => { const sam = await h.staff(); assert.equal((await overview(sam)).words.length, 0); await refused(404, `/api/words/${W}/answer`, 'POST', { right: true }, { cookie: sam }) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('add_words', { list: 'M', words: [{ word: 'nest', meaning: 'home' }] })).content[0].text.includes('1')) })
await h.screens([['Words', 'Practising'], ['Add', 'Add words'], ['Me⚙', 'home screen'], ['Learn', 'to go today']])
await h.done()
