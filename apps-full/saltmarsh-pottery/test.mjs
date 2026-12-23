import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let R, token, sam
const out = { cookie: '' }
const book = (people, run = R.id) => ok('/api/public/seats', 'POST', { run, people, name: 'Ro', email: 'ro@example.test' }, out)
const studio = () => ok('/api/studio')
const mine = () => ok('/api/public/seat/' + token, 'GET', null, out)

await test('wheels run out', async () => {
  R = (await ok('/api/public/studio', 'GET', null, out)).runs.find((r) => r.wheels === 10)
  token = (await book(8)).token
  await refused(409, '/api/public/seats', 'POST', { run: R.id, people: 3, name: 'x', email: 'x@example.test' }, out)
  await book(2)
  assert.equal((await ok('/api/public/studio', 'GET', null, out)).runs.find((r) => r.id === R.id).left, 0)
  assert.match((await mine()).code, /^[A-Z]{4}$/)
})
await test('pots need a glaze before the second firing', async () => {
  sam = await h.staff()
  const seat = (await studio()).bench.at(-1).id
  await ok('/api/pots', 'POST', { seat, what: 'Mug' }, { cookie: sam })
  const pot = (await studio()).pots[0].id
  await ok('/api/fire', 'POST', { pots: [pot] }, { cookie: sam })
  await refused(409, '/api/fire', 'POST', { pots: [pot] })
  await ok('/api/public/seat/' + token, 'POST', { what: 'glaze', pot, glaze: 'Clear' }, out)
  await ok('/api/fire', 'POST', { pots: [pot] })
  await refused(409, '/api/public/seat/' + token, 'POST', { what: 'glaze', pot, glaze: 'Tidal blue' }, out)
  await ok('/api/fire', 'POST', { pots: [pot] })
  assert.equal((await mine()).pots[0].stage_name, 'ready to collect')
  assert.ok((await ok('/api/outbox')).some((m) => m.subject === 'Your pots are ready'))
})
await test('cancel only a week out, and it frees wheels', async () => {
  time = new Date(R.date + 'T09:00:00')
  await refused(409, '/api/public/seat/' + token, 'POST', { what: 'cancel' }, out)
  time = new Date('2027-03-10T09:00:00')
  assert.equal((await ok('/api/public/seat/' + token, 'POST', { what: 'cancel' }, out)).state, 'cancelled')
  assert.equal((await ok('/api/public/studio', 'GET', null, out)).runs.find((r) => r.id === R.id).left, 8)
})
await test('new dates and MCP', async () => {
  await refused(403, '/api/runs', 'POST', { course: R.course, date: '2027-06-01', time: '18:30' }, { cookie: sam })
  await ok('/api/runs', 'POST', { course: R.course, date: '2027-06-01', time: '18:30' })
  const mcp = await h.mcp()
  assert.ok((await mcp('studio_shelf', {})).content[0].text.includes('ready to collect'))
})
await h.screens([['Kiln shelf', 'Log a pot'], ['Admin', 'API keys'], ['Classes', 'Taster evening']], { start: '/?admin', publicPages: ['/?seat=' + token] })
await h.done()
