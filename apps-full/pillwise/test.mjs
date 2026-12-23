import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T07:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let M, token
const overview = (cookie) => ok('/api/overview', 'GET', null, cookie ? { cookie } : {})
const take = (b, status) => (status ? refused(status, `/api/meds/${M}/take`, 'POST', b) : ok(`/api/meds/${M}/take`, 'POST', b))

await test('add with times', async () => {
  await refused(400, '/api/meds', 'POST', { name: 'x', dose: 'y', times: ['25:00'], per: 1, left: 1 })
  await ok('/api/meds', 'POST', { name: 'Iron', dose: '1 tablet', times: ['20:00', '08:00'], per: 1, left: 16 })
  const d = await overview()
  M = d.meds[0].id
  assert.deepEqual([d.doses.map((x) => x.time), d.meds[0].days], [['08:00', '20:00'], 8])
})
await test('never twice, never far too early', async () => {
  await take({ time: '20:00' }, 409)
  const d = await take({ time: '08:00' })
  assert.deepEqual([d.doses[0].state, d.meds[0].left], ['taken', 15])
  await take({ time: '08:00' }, 409)
  assert.equal((await take({ time: '08:00', undo: true })).meds[0].left, 16)
  await take({ time: '08:00' })
  await take({ time: '09:00' }, 400)
})
await test('missed after two hours, and low stock', async () => {
  time = new Date('2027-03-11T10:30:00')
  const d = await overview()
  assert.deepEqual(d.doses.map((x) => x.state), ['missed', 'due'])
  assert.deepEqual([d.week.at(-2).taken, d.week.at(-2).due], [1, 2])
  assert.equal((await take({ time: '08:00' })).meds[0].low, true)
  await ok(`/api/meds/${M}/refill`, 'POST', { count: 28 })
})
await test('the trusted link gives times only', async () => {
  token = (await ok('/api/watch', 'POST', { on: true })).watch
  const w = await ok('/api/public/watch/' + token, 'GET', null, { cookie: '' })
  assert.deepEqual(w.doses, [{ time: '08:00', state: 'taken' }, { time: '20:00', state: 'due' }])
  assert.ok(!JSON.stringify(w).includes('Iron'))
  await ok('/api/watch', 'POST', { on: false })
  await refused(404, '/api/public/watch/' + token, 'GET', null, { cookie: '' })
  token = (await ok('/api/watch', 'POST', { on: true })).watch
})
await test('private to each person', async () => { const sam = await h.staff(); assert.equal((await overview(sam)).meds.length, 0); await refused(404, `/api/meds/${M}`, 'DELETE', null, { cookie: sam }) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('todays_doses', {})).content[0].text.includes('Iron')) })
await h.screens([['Medicines', 'Add a medicine'], ['Week', 'Someone you trust'], ['Me⚙', 'home screen'], ['Today', 'taken today']], { publicPages: ['/?watch=' + token] })
await h.done()
