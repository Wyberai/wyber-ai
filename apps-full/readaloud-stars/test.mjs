import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T19:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let C, B
const shelf = () => ok('/api/shelf')
const read = (extra, book = B) => ok('/api/read', 'POST', { child: C, book, ...extra })

await test('a bookmark, then finished', async () => {
  await ok('/api/children', 'POST', { name: 'Noor' })
  await ok('/api/books', 'POST', { title: 'Fox', pages: 30 })
  await refused(409, '/api/books', 'POST', { title: 'Fox' })
  await ok('/api/books', 'POST', { title: 'Boats', pages: 40 })
  const d = await shelf()
  C = d.child.id; B = d.books.find((b) => b.title === 'Fox').id
  await refused(400, '/api/read', 'POST', { child: C, book: B, page: 31 })
  assert.equal((await read({ page: 10 })).newStar, true)
  assert.deepEqual((await shelf()).books.map((b) => [b.title, b.stage, b.page]), [['Boats', 'waiting', 0], ['Fox', 'halfway', 10]])
  assert.equal((await read({ finished: true, verdict: 3 })).newStar, false)
})
await test('one star a night, and streaks', async () => {
  await read({ finished: true }, (await shelf()).books[0].id)
  time = new Date('2027-03-11T19:00:00')
  await read({ page: 5 })
  const d = await shelf()
  assert.deepEqual([d.child.stars, d.child.streak, d.child.finished, d.books[1].times, d.books[1].verdict, d.books[1].stage], [2, 2, 2, 1, 3, 'halfway'])
})
await test('goal, export and MCP', async () => {
  await refused(400, `/api/children/${C}/goal`, 'POST', { goal: 40 })
  await ok(`/api/children/${C}/goal`, 'POST', { goal: 15 })
  assert.equal((await ok('/api/export')).rows.length, 4)
  const mcp = await h.mcp()
  assert.ok((await mcp('bedtime_reading', {})).content[0].text.includes('halfway'))
})
await h.screens([['Shelf', 'Add a book'], ['Diary', 'Reading diary'], ['Me⚙', 'home screen'], ['Tonight', 'stars']])
await h.done()
