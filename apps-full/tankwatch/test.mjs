import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const pool = (ph, chlorine, alkalinity) => ok('/api/tanks/t1/test', 'POST', { readings: { ph, chlorine, alkalinity } })
const tank = () => ok('/api/tanks/t1')

await test('every reading is needed', async () => { await refused(400, '/api/tanks/t1/test', 'POST', { readings: { ph: 7.4 } }) })
await test('good water is clear, then due next day', async () => {
  assert.deepEqual(await pool(7.4, 2, 100), { problems: 0, closed: false, doses: [] })
  assert.equal((await tank()).status, 'clear')
  time = new Date('2027-03-02T09:00:00')
  assert.equal((await tank()).status, 'due')
})
await test('doses scale with the water', async () => {
  const r = await pool(7.0, 2, 100)
  assert.equal(r.doses[0].grams, 3750); assert.equal(r.closed, false)
  assert.equal((await tank()).status, 'adjusting')
  const t = await tank()
  await ok(`/api/doses/${t.history[0].doses[0].id}/done`, 'POST', {})
  await refused(409, `/api/doses/${t.history[0].doses[0].id}/done`, 'POST', {})
  assert.equal((await tank()).status, 'retest')
})
let token
await test('dangerous water closes until a clean test', async () => {
  assert.equal((await pool(7.4, 8, 100)).closed, true)
  token = (await tank()).public_token
  assert.equal((await ok('/api/public/board/' + token, 'GET', null, { cookie: '' })).closed, true)
  assert.equal((await pool(7.7, 2, 100)).closed, false)
  assert.equal((await tank()).status, 'closed')
  await pool(7.4, 2, 100)
  assert.equal((await tank()).status, 'clear')
})
await test('staff test but do not add tanks', async () => { const as = { cookie: await h.staff() }; await ok('/api/tanks/t3/test', 'POST', { readings: { ph: 7, ammonia: 0, nitrite: 0, temperature: 24 } }, as); await refused(403, '/api/tanks', 'POST', { name: 'x', kind: 'pool', litres: 100, every: 1 }, as) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('water_status', {})).content[0].text.includes(token)) })
await h.screens([['Settings', 'Webhooks'], ['Water', 'Main pool']], { publicPages: ['/?board=' + token] })
await h.done()
