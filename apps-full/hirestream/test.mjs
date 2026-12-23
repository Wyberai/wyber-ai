import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build)
const { test, ok, refused } = h
await h.owner()
const person = { jobId: 'j1', name: 'Lou Park', email: 'lou@example.test', consent: true }
const out = { cookie: '' }
let cid, me, staff

await test('apply once, with consent, to open roles only', async () => {
  await refused(400, '/api/public/apply', 'POST', { ...person, consent: false }, out)
  await refused(400, '/api/public/apply', 'POST', { ...person, link: 'javascript:alert(1)' }, out)
  await ok('/api/public/apply', 'POST', person, out)
  await refused(409, '/api/public/apply', 'POST', person, out)
  await ok('/api/jobs/j2', 'PATCH', { title: 'Support specialist', description: 'x', status: 'closed' })
  await refused(409, '/api/public/apply', 'POST', { ...person, jobId: 'j2' }, out)
  assert.equal((await ok('/api/public/careers', 'GET', null, out)).jobs.length, 1)
  cid = (await ok('/api/candidates')).find((c) => c.email === person.email).id
})
await test('scorecards stay hidden until you add yours', async () => {
  await ok(`/api/candidates/${cid}/score`, 'POST', { rating: 5, notes: 'Owner view' })
  staff = { cookie: await h.staff() }
  const before = await ok('/api/candidates/' + cid, 'GET', null, staff)
  assert.equal(before.scores.length, 0); assert.equal(before.hidden, 1); assert.equal(before.rating, null)
  await ok(`/api/candidates/${cid}/score`, 'POST', { rating: 3, notes: 'Mine' }, staff)
  const after = await ok('/api/candidates/' + cid, 'GET', null, staff)
  assert.equal(after.scores.length, 2); assert.equal(after.rating, 4)
})
await test('interviews cannot clash', async () => {
  me = (await ok('/api/me')).user.id
  const slot = { userId: me, date: '2027-05-04', start: 600, minutes: 60 }
  await ok(`/api/candidates/${cid}/interviews`, 'POST', slot)
  assert.equal((await ok('/api/candidates/' + cid)).stage, 'interview')
  await refused(409, '/api/candidates/c2/interviews', 'POST', { ...slot, start: 630 })
  await ok('/api/candidates/c2/interviews', 'POST', { ...slot, start: 660 })
})
await test('rejection needs a reason the candidate never sees', async () => {
  await refused(400, '/api/candidates/c2', 'PATCH', { stage: 'rejected' })
  await ok('/api/candidates/c2', 'PATCH', { stage: 'rejected', reason: 'PRIVATE-REASON' })
  assert.ok(!(await ok('/api/outbox')).some((m) => m.body.includes('PRIVATE-REASON')))
  assert.equal((await ok('/api/interviews')).length, 1)
})
await test('hired is final and counted', async () => {
  await ok('/api/candidates/c1', 'PATCH', { stage: 'hired' })
  await refused(409, '/api/candidates/c1', 'PATCH', { stage: 'applied' })
  const r = await ok('/api/report')
  assert.equal(r.hired, 1); assert.equal(r.daysToHire, 5)
})
await test('erasing removes the person and their messages', async () => {
  await refused(403, '/api/candidates/' + cid, 'DELETE', null, staff)
  await ok('/api/candidates/' + cid, 'DELETE')
  await refused(404, '/api/candidates/' + cid)
  assert.ok(!(await ok('/api/outbox')).some((m) => m.recipient === person.email))
})
await test('staff cannot post jobs; signed out sees nothing', async () => {
  await refused(403, '/api/jobs', 'POST', { title: 'x', description: 'y' }, staff)
  await refused(401, '/api/candidates', 'GET', null, out)
})
await test('MCP', async () => {
  const mcp = await h.mcp()
  assert.ok(!(await mcp('list_candidates', { jobId: 'j2' })).isError)
  assert.equal((await mcp('move_candidate', { id: 'c1', stage: 'offer' })).isError, true)
})
await h.screens([['Jobs', 'Product designer'], ['Interviews', 'No interviews'], ['Reports', 'Days to hire'], ['Settings', 'Webhooks'], ['Pipeline', 'Mei Tanaka']], { publicPages: ['/?careers'], extra: async ({ click, has, shot }) => { await click('Mei Tanaka', 'button.person'); await has('Scorecards'); await shot('hirestream-candidate') } })
await h.done()
