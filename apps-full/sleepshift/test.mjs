import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, plan } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const rest = (cookie) => ok('/api/rest', 'GET', null, cookie ? { cookie } : {})

await test('windows fit the shift', () => {
  assert.deepEqual([plan({ kind: 'early', start: '06:00', end_: '14:00' }, 480).from, plan({ kind: 'early', start: '06:00', end_: '14:00' }, 480).to], ['20:45', '04:45'])
  assert.deepEqual([plan({ kind: 'night', start: '22:00', end_: '06:00' }, 420).from, plan({ kind: 'night', start: '22:00', end_: '06:00' }, 420).to], ['07:30', '14:30'])
  assert.equal(plan(null, 480).to, '07:00')
})
await test('a run of nights', async () => {
  await ok('/api/shifts', 'POST', { date: '2027-03-10', kind: 'night', days: 3 })
  await refused(400, '/api/shifts', 'POST', { date: '2027-03-10', kind: 'split' })
  await ok('/api/shifts', 'POST', { date: '2027-03-09', kind: 'night' })
  const d = await rest()
  assert.equal(d.nights[2].shift.kind, 'night')
  assert.ok(d.warning.includes('nights'))
})
await test('debt builds and pays back slowly', async () => {
  await ok('/api/sleeps', 'POST', { date: '2027-03-08', minutes: 300 })
  await ok('/api/sleeps', 'POST', { date: '2027-03-09', minutes: 300 })
  assert.equal((await rest()).debt, 360)
  assert.ok((await rest()).warning.includes('short'))
  await ok('/api/sleeps', 'POST', { minutes: 600 })
  const d = await rest()
  assert.deepEqual([d.debt, d.nights[0].stage, d.past.at(-1).stage], [300, 'rested', 'short'])
  await refused(400, '/api/sleeps', 'POST', { date: '2027-03-11', minutes: 60 })
})
await test('private to each person', async () => { const sam = await h.staff(); assert.deepEqual([(await rest(sam)).debt, (await rest(sam)).nights[0].shift], [0, null]) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('sleep_plan', {})).content[0].text.includes('night')) })
await h.screens([['Rota', 'Set shifts'], ['Week', 'Sleep you need'], ['Me⚙', 'home screen'], ['Tonight', 'How did you sleep']])
await h.done()
