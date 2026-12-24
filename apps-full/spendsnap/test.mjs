import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-01-31T12:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const month = (m, cookie) => ok('/api/month' + (m ? '?month=' + m : ''), 'GET', null, cookie ? { cookie } : {})
const snap = (b) => ok('/api/spends', 'POST', b)

await test('snap, sort, review', async () => {
  await refused(400, '/api/spends', 'POST', { what: 'x', cents: 0 })
  await snap({ what: 'Cafe', cents: 500 })
  let d = await month()
  assert.deepEqual([d.unsorted, d.spends[0].stage], [1, 'new'])
  await refused(409, `/api/spends/${d.spends[0].id}`, 'POST', { reviewed: true })
  await refused(400, `/api/spends/${d.spends[0].id}`, 'POST', { category: 'Yachts' })
  await ok(`/api/spends/${d.spends[0].id}`, 'POST', { category: 'Food' })
  await ok(`/api/spends/${d.spends[0].id}`, 'POST', { reviewed: true })
  assert.equal((await month()).spends[0].stage, 'reviewed')
})
await test('the same shop is sorted for you', async () => { assert.equal((await snap({ what: 'cafe', cents: 300 })).category, 'Food') })
await test('budgets and going over', async () => {
  await ok('/api/budgets', 'POST', { category: 'Food', cents: 700 })
  const food = (await month()).categories.find((c) => c.category === 'Food')
  assert.deepEqual([food.spent, food.left], [800, -100])
})
await test('monthly purchases roll forward, short months included', async () => {
  await snap({ what: 'Gym', cents: 2000, category: 'Fun', repeat: true })
  time = new Date('2027-03-30T12:00:00')
  assert.equal((await month('2027-02')).spends.find((s) => s.what === 'Gym').date, '2027-02-28')
  assert.equal((await month('2027-03')).spends.filter((s) => s.what === 'Gym').length, 1)
  assert.equal((await month('2027-03')).spends.filter((s) => s.what === 'Gym').length, 1)
})
await test('private to each person, and exportable', async () => {
  const sam = await h.staff()
  assert.equal((await month('2027-01', sam)).total, 0)
  assert.equal((await ok('/api/export')).rows.length, 6)
})
await test('MCP', async () => { const mcp = await h.mcp(); await mcp('note_purchase', { what: 'Train', amount: 7.5 }); assert.ok((await mcp('month_spending', {})).content[0].text.includes('unsorted')) })
await h.screens([['Sort', 'to sort'], ['Budget', 'Set a budget'], ['Me', 'home screen'], ['Snap', 'this month']])
await h.done()
