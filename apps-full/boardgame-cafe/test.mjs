import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let duel, word, token
const floor = () => ok('/api/floor')
const book = (extra = {}, status) => { const body = { date: '2027-03-01', slot: 15, people: 2, name: 'N', email: 'n@example.test', ...extra }; return status ? refused(status, '/api/public/book', 'POST', body, out) : ok('/api/public/book', 'POST', body, out) }
const act = (bid, what, body = {}, status) => (status ? refused(status, `/api/bookings/${bid}/${what}`, 'POST', body) : ok(`/api/bookings/${bid}/${what}`, 'POST', body))

await test('the smallest table that fits; no doubles', async () => {
  const g = (await floor()).games
  duel = g.find((x) => x.name === 'Duel of Lanterns').id; word = g.find((x) => x.name === 'Word Heist').id
  token = (await book()).token
  assert.equal((await floor()).bookings[0].tableName, 'Window')
  await book({ people: 9 }, 409)
  await book({ game: word }, 400)
  await book({ slot: 9 }, 409)
})
await test('one copy, one table', async () => {
  await book({ people: 3, game: word })
  await book({ people: 3, game: word }, 409)
  await book({ people: 3, game: word, slot: 18 })
})
await test('tab, missing pieces and the bill', async () => {
  time = new Date('2027-03-01T15:00:00')
  const b = (await floor()).bookings.find((x) => x.name === 'N' && x.gameName === 'Word Heist' && x.slot === 15)
  await act(b.id, 'add', { item: (await floor()).menu[0].id, qty: 1 }, 409)
  await act(b.id, 'seat')
  const toast = (await floor()).menu.find((m) => m.name === 'Toastie')
  await act(b.id, 'add', { item: toast.id, qty: 2 })
  assert.equal((await floor()).bookings.find((x) => x.id === b.id).tab.total, 3 * 500 + 2 * 750)
  const other = (await floor()).bookings.find((x) => x.tableName === 'Window')
  await act(other.id, 'seat')
  await act(other.id, 'game', { game: word }, 409)
  await act(other.id, 'game', { game: duel })
  await act(b.id, 'close', { missing: 'one timer' })
  assert.equal((await floor()).games.find((x) => x.id === word).stage, 'missing pieces')
  assert.equal((await floor()).takings, 3000)
})
await test('the public page names no one', async () => { const s = JSON.stringify(await ok('/api/public/cafe?people=2', 'GET', null, out)); assert.ok(!s.includes('example.test') && !s.includes('timer')) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('shelf', {})).content[0].text.includes('example.test')) })
await h.screens([['Shelf', 'Add or update game'], ['Settings', 'Webhooks'], ['Floor', 'Window']], { publicPages: ['/?cafe', '/?booking=' + token] })
await h.done()
