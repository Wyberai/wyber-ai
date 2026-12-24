import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, streak } from './app.mjs'

// Wednesday 10 March 2027.
const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let H, sam
const all = () => ok('/api/today')

await test('streaks count only due days', async () => {
  const marks = { '2027-03-01': 'done', '2027-03-03': 'done', '2027-03-08': 'skipped', '2027-03-10': 'done' }
  assert.deepEqual(streak([0, 2], '2027-03-01', marks, '2027-03-10'), { current: 3, best: 3, rate: 100 })
  assert.equal(streak([0, 2], '2027-03-01', { '2027-03-01': 'done', '2027-03-10': 'done' }, '2027-03-10').current, 1)
})
await test('tick, back-fill a week, no further', async () => {
  await refused(400, '/api/habits', 'POST', { name: 'x', days: [] })
  H = (await ok('/api/habits', 'POST', { name: 'Walk', days: [0, 1, 2, 3, 4, 5, 6] })).id
  await ok(`/api/habits/${H}/mark`, 'POST', { date: '2027-03-09', state: 'done' })
  assert.equal((await ok(`/api/habits/${H}/mark`, 'POST', { state: 'done' })).current, 2)
  await refused(400, `/api/habits/${H}/mark`, 'POST', { date: '2027-03-01', state: 'done' })
  await refused(400, `/api/habits/${H}/mark`, 'POST', { date: '2027-03-11', state: 'done' })
})
await test('each person sees only their own', async () => {
  sam = await h.staff()
  const theirs = await ok('/api/today', 'GET', null, { cookie: sam })
  assert.equal(theirs.habits.length, 0)
  await refused(404, `/api/habits/${H}/mark`, 'POST', { state: 'done' }, { cookie: sam })
})
await test('MCP ticks for the owner', async () => { const mcp = await h.mcp(); assert.ok((await mcp('tick_habit', { name: 'walk' })).content[0].text.includes('"current":2')); assert.equal((await all()).habits.length, 1) })
await test('manifest and worker are served', async () => { for (const p of ['/manifest.json', '/sw.js', '/icon.svg', '/phone.js']) assert.equal((await fetch(h.base + p)).status, 200, p) })
await h.screens([['Streaks', 'Tap a day'], ['Me', 'home screen'], ['Today', 'kept today']], { extra: async ({ page, click, has }) => {
  // Lose the connection, tick, reconnect: the change arrives.
  await ok(`/api/habits/${H}/mark`, 'POST', { state: 'clear' })
  await click('Streaks', 'nav button'); await click('Today', 'nav button'); await has('0/1')
  await page.setOfflineMode(true)
  const kept = await page.evaluate(async (hid) => (await import('/phone.js')).send('/habits/' + hid + '/mark', 'POST', { state: 'done' }), H)
  assert.deepEqual(kept, { queued: true })
  assert.equal((await all()).habits[0].today, null)
  await page.setOfflineMode(false)
  await has('1/1')
  assert.equal((await all()).habits[0].today, 'done')
} })
await h.done()
