import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, pace } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T15:00:00') })
const { test, ok, refused } = h
await h.owner()
let d
const today = (cookie) => ok('/api/today', 'GET', null, cookie ? { cookie } : {})

await test('pace across the waking day', () => {
  assert.equal(pace(2000, 420, 1380, 420), 0)
  assert.equal(pace(2000, 420, 1380, 900), 1000)
  assert.equal(pace(2000, 420, 1380, 1400), 2000)
})
await test('logging, shares and pace', async () => {
  d = await today()
  assert.deepEqual([d.cups.length, d.due, d.behind], [3, 1000, 1000])
  const tea = d.cups.find((c) => c.name === 'Tea')
  assert.equal((await ok('/api/drinks', 'POST', { cup: tea.id })).drunk, 160)
})
await test('planned drinks count only when had', async () => {
  const bottle = d.cups.find((c) => c.name === 'Bottle')
  const r = await ok('/api/drinks', 'POST', { cup: bottle.id, at: '18:00' })
  assert.equal(r.drunk, 160)
  const p = r.drinks.find((x) => x.state === 'planned')
  assert.equal((await ok(`/api/drinks/${p.id}/logged`, 'POST', {})).drunk, 660)
  await refused(409, `/api/drinks/${p.id}/logged`, 'POST', {})
})
await test('goal, streak and limits', async () => {
  await refused(400, '/api/plan', 'POST', { goal: 100, wake: '07:00', sleep: '23:00' })
  const r = await ok('/api/plan', 'POST', { goal: 600, wake: '07:00', sleep: '23:00' })
  assert.equal(r.streak, 1)
  await refused(400, '/api/cups', 'POST', { name: 'Vat', ml: 9000, counts: 100 })
})
await test('separate people', async () => {
  const sam = await h.staff()
  assert.equal((await today(sam)).drunk, 0)
  const mine = (await today()).drinks[0]
  await refused(404, `/api/drinks/${mine.id}/remove`, 'POST', {}, { cookie: sam })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('log_drink', { cup: 'glass of water' })).content[0].text.includes('910')) })
await h.screens([['Week', 'Last seven days'], ['Cups', 'Daily amount'], ['Me', 'home screen'], ['Today', '910']])
await h.done()
