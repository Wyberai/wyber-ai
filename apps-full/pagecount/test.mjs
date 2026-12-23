import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T20:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let B
const shelf = (cookie) => ok('/api/shelf', 'GET', null, cookie ? { cookie } : {})
const page = (n, status) => (status ? refused(status, `/api/books/${B}/page`, 'POST', { page: n }) : ok(`/api/books/${B}/page`, 'POST', { page: n }))

await test('add and start', async () => {
  await refused(400, '/api/books', 'POST', { title: 'x', author: 'y', pages: 0 })
  B = (await ok('/api/books', 'POST', { title: 'Tides', author: 'A', pages: 100 })).id
  assert.equal((await page(20)).state, 'reading')
  await page(20, 400)
  await page(101, 400)
})
await test('pace to a date and streak', async () => {
  await refused(400, `/api/books/${B}/due`, 'POST', { due: '2027-03-01' })
  await ok(`/api/books/${B}/due`, 'POST', { due: '2027-03-13' })
  assert.equal((await shelf()).books[0].perDay, 20)
  time = new Date('2027-03-11T20:00:00')
  await page(40)
  const s = await shelf()
  assert.deepEqual([s.streak, s.pagesToday, s.books[0].perDay], [2, 20, 20])
})
await test('finishing, rating and the yearly count', async () => {
  await refused(409, `/api/books/${B}/rate`, 'POST', { stars: 4 })
  assert.equal((await page(100)).state, 'finished')
  await page(50, 409)
  await ok(`/api/books/${B}/rate`, 'POST', { stars: 4 })
  assert.equal((await shelf()).finishedThisYear, 1)
})
await test('separate shelves', async () => { const sam = await h.staff(); assert.equal((await shelf(sam)).books.length, 0); await refused(404, `/api/books/${B}`, 'DELETE', null, { cookie: sam }) })
await test('MCP', async () => { const mcp = await h.mcp(); await mcp('add_book', { title: 'Next one', author: 'B', pages: 90 }); assert.equal((await shelf()).books.length, 2) })
await h.screens([['Shelf', 'Add a book'], ['Year', 'Pages this week'], ['Me', 'home screen'], ['Reading', 'in a row']])
await h.done()
