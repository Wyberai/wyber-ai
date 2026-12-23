import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let M, N
const walk = () => ok('/api/walk')
const read = (value, extra = {}, mid = M) => ok(`/api/meters/${mid}/read`, 'POST', { value, ...extra })
async function newRound(name) { await ok('/api/rounds', 'POST', { name }) }
const closeRound = () => ok('/api/rounds/close', 'POST', {})

await test('meters in walking order', async () => {
  await ok('/api/meters', 'POST', { street: 'Elm', number: '1', serial: 'a1', digits: 4 })
  await ok('/api/meters', 'POST', { street: 'Elm', number: '3', serial: 'a2', digits: 4 })
  await refused(409, '/api/meters', 'POST', { street: 'Elm', number: '5', serial: 'A1' })
  ;[M, N] = (await walk()).meters.map((m) => m.id)
  await refused(409, `/api/meters/${M}/read`, 'POST', { value: 1 })
})
await test('history builds up', async () => {
  for (const [name, value] of [['Jan', 100], ['Feb', 200], ['Mar', 300]]) { await newRound(name); await read(value); await closeRound() }
  await newRound('Apr')
  assert.equal((await walk()).meters[0].last, 300)
})
await test('odd readings need a second look', async () => {
  await refused(409, `/api/meters/${M}/read`, 'POST', { value: 900 })
  await refused(409, `/api/meters/${M}/read`, 'POST', { value: 250 })
  await refused(409, `/api/meters/${M}/read`, 'POST', { value: 300 })
  await refused(400, `/api/meters/${M}/read`, 'POST', { value: 10000 })
  assert.equal((await read(400)).flag, '')
  assert.equal((await read(900, { sure: true })).flag, 'much more than usual')
})
await test('no access needs a reason', async () => {
  await refused(400, `/api/meters/${N}/noaccess`, 'POST', {})
  await ok(`/api/meters/${N}/noaccess`, 'POST', { note: 'Dog' })
  const v = await walk()
  assert.deepEqual([v.meters[1].stage, v.streets[0].done], ['no access', 2])
  assert.equal((await ok('/api/export/' + v.round.id)).rows.length, 3)
})
await test('the clock going round is not flagged', async () => {
  await closeRound(); await newRound('May')
  await read(9990, { sure: true }); await closeRound(); await newRound('Jun')
  assert.equal(await (async () => (await ok(`/api/meters/${M}/read`, 'POST', { value: 40 })).flag)(), '')
})
await test('only the owner closes rounds', async () => { const sam = await h.staff(); await refused(403, '/api/rounds/close', 'POST', {}, { cookie: sam }) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('round_progress', {})).content[0].text.includes('Jun')) })
await h.screens([['Meters', 'Add a meter'], ['Rounds', 'Download spreadsheet'], ['Me⚙', 'home screen'], ['Walk', 'Elm']])
await h.done()
