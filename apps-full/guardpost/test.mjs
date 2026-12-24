import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T20:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const out = { cookie: '' }
const at = (t) => { time = new Date('2027-03-01T' + t + ':00') }
let sid, codes, n, token
const duty = () => ok('/api/duty', 'GET', null, as)
const scan = (code) => ok('/api/duty/scan', 'POST', { code }, as)

await test('a shift needs checkpoints', async () => {
  sid = (await ok('/api/sites', 'POST', { name: 'Depot', client: 'C', every: 60 })).id
  await refused(409, '/api/duty/start', 'POST', { siteId: sid }, as)
  codes = []
  for (const name of ['A', 'B']) codes.push((await ok(`/api/sites/${sid}/points`, 'POST', { name })).code)
  await refused(403, `/api/sites/${sid}/points`, 'GET', null, as)
  await ok('/api/duty/start', 'POST', { siteId: sid }, as)
  assert.ok(!JSON.stringify(await duty()).includes(codes[0]))
})
await test('a round is every checkpoint once', async () => {
  await refused(404, '/api/duty/scan', 'POST', { code: 'NOPE' }, as)
  at('20:20'); await scan(codes[0].toLowerCase())
  await refused(409, '/api/duty/scan', 'POST', { code: codes[0] }, as)
  await scan(codes[1])
  assert.equal((await duty()).shift.rounds, 1)
})
await test('missed rounds are counted and shown', async () => {
  at('22:30')
  const s = (await ok('/api/sites'))[0]
  assert.equal(s.missed, 2); assert.ok(s.overdue)
})
await test('incidents only move forward and supervisors close them', async () => {
  n = (await ok('/api/incidents', 'POST', { siteId: sid, severity: 'high', what: 'Fence cut' }, as)).number
  await ok('/api/incidents/' + n, 'POST', { note: 'Attending', stage: 'attending' }, as)
  await refused(409, '/api/incidents/' + n, 'POST', { note: 'x', stage: 'reported' }, as)
  await refused(403, '/api/incidents/' + n, 'POST', { note: 'x', stage: 'closed' }, as)
  await refused(400, '/api/incidents/' + n, 'POST', { stage: 'actioned' }, as)
  await ok('/api/incidents/' + n, 'POST', { note: 'Repaired', stage: 'closed' })
  await refused(409, '/api/incidents/' + n, 'POST', { note: 'again' })
})
await test('the client sees their site without guard names', async () => {
  await ok('/api/duty/end', 'POST', { handover: 'Fence repaired' }, as)
  token = (await ok(`/api/sites/${sid}/link`)).token
  const r = await ok(`/api/public/client/${token}?date=2027-03-01`, 'GET', null, out)
  assert.equal(r.rounds, 1); assert.equal(r.incidents.length, 1)
  assert.ok(!JSON.stringify(r).includes((await ok(`/api/report?site=${sid}&date=2027-03-01`)).shifts[0].guard))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('sites', {})).content[0].text.includes(token)) })
await h.screens([['On duty', 'Start shift'], ['Incidents', 'Fence cut'], ['Daily report', 'Depot'], ['Settings', 'Webhooks'], ['Watch', 'Unmanned']], { publicPages: ['/?client=' + token] })
await h.done()
