import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let clock = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const sam = (await ok('/api/me', 'GET', null, as)).user.id
const step = (n, body, opts) => ok(`/api/findings/${n}/step`, 'POST', body, opts)
let n

await test('severity sets the due date', async () => {
  n = (await ok('/api/findings', 'POST', { auditId: 'a1', title: 'Open port', likelihood: 4, impact: 5 })).number
  const f = await ok('/api/findings/' + n)
  assert.equal(f.severity, 'critical'); assert.equal(f.due, '2027-03-08')
})
await test('fix needs a plan and evidence', async () => {
  await refused(403, `/api/findings/${n}/step`, 'POST', { action: 'start', plan: 'x' }, as)
  await ok(`/api/findings/${n}/assign`, 'POST', { ownerId: sam })
  await step(n, { action: 'start', plan: 'Close it' }, as)
  await refused(409, `/api/findings/${n}/step`, 'POST', { action: 'fixed' }, as)
  await refused(400, `/api/findings/${n}/evidence`, 'POST', { note: 'x', link: 'javascript:1' }, as)
  await ok(`/api/findings/${n}/evidence`, 'POST', { note: 'Scan shows closed' }, as)
  await step(n, { action: 'fixed' }, as)
})
await test('the fixer cannot verify', async () => {
  await refused(403, `/api/findings/${n}/step`, 'POST', { action: 'verify' }, as)
  await refused(400, `/api/findings/${n}/step`, 'POST', { action: 'reject' })
  await step(n, { action: 'verify' })
  await refused(409, `/api/findings/${n}/evidence`, 'POST', { note: 'late' })
  assert.equal((await ok('/api/findings/' + n)).trail.length, 6)
})
await test('accepted risk comes back', async () => {
  const m = (await ok('/api/findings', 'POST', { auditId: 'a1', title: 'Old TLS', likelihood: 2, impact: 2 })).number
  await refused(400, `/api/findings/${m}/step`, 'POST', { action: 'accept', until: '2029-01-01', reason: 'x' })
  await step(m, { action: 'accept', until: '2027-04-01', reason: 'Retiring soon' })
  assert.equal((await ok('/api/report')).open, 0)
  clock = new Date('2027-10-01T10:00:00')
  const f = await ok('/api/findings/' + m)
  assert.equal(f.status, 'logged'); assert.equal(f.lapsed, true); assert.equal(f.overdue, true)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('open_findings', {})).content[0].text.includes('ownerEmail')) })
clock = new Date()
await h.screens([['Heat map', 'Likelihood'], ['Audits', 'Annual security review'], ['Settings', 'Webhooks'], ['Findings', 'closed (2)']])
await h.done()
