import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let clock = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const tech = (await ok('/api/me', 'GET', null, as)).user.id
const png = 'data:image/png;base64,iVBORw0KGgo='
const base = { customer: 'C', address: 'A', task: 'T', date: '2027-03-01', time: '09:00', minutes: 60, techId: tech }
const step = (n, body, opts) => ok(`/api/jobs/${n}/step`, 'POST', body, opts)
let a, b

await test('one technician cannot be double-booked', async () => {
  a = (await ok('/api/jobs', 'POST', base)).number
  await refused(409, '/api/jobs', 'POST', { ...base, time: '09:30' })
  b = (await ok('/api/jobs', 'POST', { ...base, time: '10:00' })).number
  await refused(409, '/api/jobs/' + b, 'PATCH', { ...base, time: '09:00' })
})
await test('one job on site at a time, parts from stock', async () => {
  await refused(409, `/api/jobs/${a}/step`, 'POST', { action: 'part', partId: 'p2', qty: 1 }, as)
  await step(a, { action: 'arrive' }, as)
  await refused(409, `/api/jobs/${b}/step`, 'POST', { action: 'arrive' }, as)
  await refused(409, `/api/jobs/${a}/step`, 'POST', { action: 'part', partId: 'p2', qty: 99 }, as)
  await step(a, { action: 'part', partId: 'p2', qty: 1 }, as)
  assert.equal((await ok('/api/parts')).find((p) => p.id === 'p2').stock, 3)
})
await test('finishing needs a signature; labour in quarter hours', async () => {
  clock = new Date('2027-03-01T10:20:00')
  await refused(400, `/api/jobs/${a}/step`, 'POST', { action: 'finish', findings: 'x', signedBy: 'C', signature: '' }, as)
  await step(a, { action: 'finish', findings: 'Fixed', signedBy: 'C', signature: png }, as)
  const j = await ok('/api/jobs/' + a)
  assert.equal(j.billedMinutes, 90); assert.equal(j.total, 6000 + 11700 + 16500)
})
await test('invoiced once, numbered', async () => {
  await refused(403, `/api/jobs/${a}/invoice`, 'POST', {}, as)
  assert.equal((await ok(`/api/jobs/${a}/invoice`, 'POST', {})).invoice, 'INV-2027-0001')
  await refused(409, `/api/jobs/${a}/invoice`, 'POST', {})
  await refused(409, `/api/jobs/${b}/invoice`, 'POST', {})
  const { token } = await ok('/api/jobs/' + a)
  assert.equal((await ok('/api/public/invoice/' + token, 'GET', null, { cookie: '' })).total, 34200)
})
await test('technicians only work their own jobs', async () => {
  const other = (await ok('/api/jobs', 'POST', { ...base, time: '14:00', techId: '' })).number
  await refused(403, `/api/jobs/${other}/step`, 'POST', { action: 'arrive' }, as)
  await refused(403, '/api/jobs', 'POST', base, as)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('jobs_on', { date: '2027-03-01' })).content[0].text.includes('signature')) })
const link = (await ok('/api/jobs/' + a)).token
await h.screens([['All jobs', 'INV-2027-0001'], ['Parts', 'Thermostat'], ['Settings', 'Webhooks'], ['The day', 'Unassigned']], { publicPages: ['/?invoice=' + link] })
await h.done()
