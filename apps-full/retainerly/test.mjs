import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-15T12:00:00') })
const { test, ok, refused } = h
await h.owner()
const r = { client: 'Acme', fee: 100000, hours: 10, overRate: 6000, rollover: 30, start: '2027-01-01' }
let rid
const log = (date, minutes) => ok('/api/logs', 'POST', { retainerId: rid, date, minutes, task: 'Work' })
const month = async (m) => (await ok('/api/retainers/' + rid)).history.find((p) => p.month === m)

await test('rollover is capped and lasts one month', async () => {
  rid = (await ok('/api/retainers', 'POST', r)).id
  await log('2027-01-10', 60)
  assert.equal((await month('2027-02')).carried, 180)
  await log('2027-02-10', 180)
  assert.equal((await month('2027-03')).carried, 180)
  await log('2027-02-11', 660)
  assert.equal((await month('2027-02')).over, 60); assert.equal((await month('2027-02')).overCharge, 6000)
  assert.equal((await month('2027-03')).carried, 0)
})
await test('a finished month bills once and then locks', async () => {
  await refused(400, '/api/bill', 'POST', { month: '2027-03' })
  assert.deepEqual(await ok('/api/bill', 'POST', { month: '2027-02' }), { count: 1, total: 106000 })
  await refused(409, '/api/bill', 'POST', { month: '2027-02' })
  await refused(409, '/api/logs', 'POST', { retainerId: rid, date: '2027-02-12', minutes: 5, task: 'late' })
  await refused(400, '/api/logs', 'POST', { retainerId: rid, date: '2027-04-01', minutes: 5, task: 'future' })
})
await test('client page shows hours only', async () => {
  const { token } = await ok('/api/retainers/' + rid)
  const page = await ok('/api/public/usage/' + token, 'GET', null, { cookie: '' })
  assert.ok(!/fee|overCharge|Owner/.test(JSON.stringify(page)))
})
await test('paused retainers take no time; staff cannot see money', async () => {
  const as = { cookie: await h.staff() }
  await refused(403, '/api/report', 'GET', null, as)
  await refused(403, '/api/retainers', 'POST', r, as)
  await ok('/api/retainers/' + rid, 'PATCH', { ...r, paused: true })
  await refused(409, '/api/logs', 'POST', { retainerId: rid, minutes: 5, task: 'x' }, as)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('retainer_status', {})).content[0].text.includes('token')) })
await h.screens([['Billing', 'Monthly retainers'], ['Settings', 'Webhooks'], ['Retainers', 'Acme']])
await h.done()
