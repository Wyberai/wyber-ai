import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, dueOn } from './app.mjs'

let time = new Date('2027-03-01T09:00:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let round, sites, stops
const sheet = (d = '') => ok(`/api/sheet?round=${round.id}${d ? '&date=' + d : ''}`)
const drive = (body, status) => (status ? refused(status, '/api/public/driver/' + round.token, 'POST', body, out) : ok('/api/public/driver/' + round.token, 'POST', body, out))

await test('fortnightly sites appear every other week', async () => {
  assert.equal(dueOn({ start: '2027-03-01', weeks: 2 }, '2027-03-08'), false)
  await ok('/api/rounds', 'POST', { name: 'R', weekday: 1 })
  round = (await ok('/api/rounds')).rounds[0]
  const base = { address: 'x', email: 'x@example.test', round: round.id, bins: 1, waste: 'General' }
  await refused(400, '/api/sites', 'POST', { ...base, name: 'A', weeks: 1, start: '2027-03-02' })
  await ok('/api/sites', 'POST', { ...base, name: 'A', weeks: 1, start: '2027-03-01' })
  await ok('/api/sites', 'POST', { ...base, name: 'B', weeks: 2, start: '2027-03-01' })
  stops = await sheet()
  assert.equal(stops.length, 2)
  assert.equal((await sheet('2027-03-08')).length, 1)
  assert.equal((await sheet('2027-03-02')).length, 0)
})
await test('every stop needs a weight or a reason, once', async () => {
  await drive({ id: stops[0].id, stage: 'collected' }, 400)
  await drive({ id: stops[0].id, stage: 'collected', kg: 30 })
  await drive({ id: stops[0].id, stage: 'collected', kg: 30 }, 409)
  await drive({ id: stops[1].id, stage: 'missed', reason: 'Because' }, 400)
  await drive({ id: stops[1].id, stage: 'missed', reason: 'No access', note: 'Gate' })
  assert.deepEqual((await ok('/api/report')).reasons, [{ why: 'No access', n: 1 }])
})
await test('a missed customer can ask for one return visit', async () => {
  sites = (await ok('/api/rounds')).sites
  await refused(409, '/api/public/site/' + sites[0].token, 'POST', {}, out)
  assert.equal((await ok('/api/public/site/' + sites[1].token, 'POST', {}, out)).date, '2027-03-02')
  await refused(409, '/api/public/site/' + sites[1].token, 'POST', {}, out)
})
await test('drivers only act on today', async () => {
  const next = (await sheet('2027-03-08'))[0]
  await drive({ id: next.id, stage: 'en route' }, 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('month_report', {})).content[0].text.includes(sites[0].token)) })
await h.screens([['Customers', 'B'], ['Report', 'No access'], ['Settings', 'Webhooks'], ['Rounds', 'collected']], { publicPages: ['/?driver=' + round.token, '/?site=' + sites[1].token] })
await h.done()
