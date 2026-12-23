import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let F, A, B, sam
const out = { cookie: '' }
const ask = async (name, call, others = '', service = 0) => (await ok('/api/public/matters', 'POST', { service: F.services[service].id, call, name, email: 'c@example.test', phone: '1', others }, out)).token
const desk = async () => (await ok('/api/desk')).matters
const mine = (t) => ok('/api/public/matter/' + t, 'GET', null, out)
const act = (t, body) => ok('/api/public/matter/' + t, 'POST', body, out)

await test('call slots and conflicts', async () => {
  F = await ok('/api/public/firm', 'GET', null, out)
  assert.equal(F.calls[0], '2027-03-11 09:30')
  A = await ask('Ann Lee', F.calls[0])
  await refused(409, '/api/public/matters', 'POST', { service: F.services[0].id, call: F.calls[0], name: 'x', email: 'x@example.test', phone: '1' }, out)
  B = await ask('Bo Day', F.calls[1], 'Ann Lee', 5)
  const d = await desk()
  assert.deepEqual([d[0].conflicts.length, d[1].conflicts], [1, ['Ann Lee is already a client']])
  assert.ok(!('token' in d[0]))
})
await test('quote needs the conflict cleared, then a signature', async () => {
  sam = await h.staff()
  const [a, b] = await desk()
  await refused(403, `/api/matters/${a.id}/quote`, 'POST', { fee: 100 }, { cookie: sam })
  await refused(409, `/api/matters/${b.id}/quote`, 'POST', { fee: 100 })
  await ok(`/api/matters/${a.id}/quote`, 'POST', { fee: 18000, cleared: true })
  await refused(400, '/api/public/matter/' + A, 'POST', { what: 'sign', signature: 'Ann' }, out)
  const v = await act(A, { what: 'sign', signature: 'ann lee' })
  assert.deepEqual([v.state, v.papers.length, 'others' in v, 'conflicts' in v], ['signed', 3, false, false])
})
await test('papers, draft, changes, approval', async () => {
  const a = (await desk()).find((m) => m.name === 'Ann Lee')
  await refused(409, `/api/matters/${a.id}`, 'POST', { what: 'draft', draft: 'I leave' })
  for (const p of a.papers) await ok(`/api/matters/${a.id}`, 'POST', { what: 'paper', paper: p.id }, { cookie: sam })
  await ok(`/api/matters/${a.id}`, 'POST', { what: 'draft', draft: 'I leave' })
  await act(A, { what: 'change', comment: 'Add the cat' })
  assert.equal((await desk()).find((m) => m.id === a.id).comment, 'Add the cat')
  await ok(`/api/matters/${a.id}`, 'POST', { what: 'draft', draft: 'I leave, and the cat' })
  assert.equal((await act(A, { what: 'approve' })).state, 'approved')
  await refused(409, '/api/public/matter/' + A, 'POST', { what: 'approve' }, out)
  await ok(`/api/matters/${a.id}`, 'POST', { what: 'complete' })
  await refused(409, '/api/public/matter/' + B, 'POST', { what: 'sign', signature: 'Bo Day' }, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('matter_status', {})).content[0].text; assert.ok(t.includes('Bo Day') && !t.includes('@')) })
assert.ok((await mine(A)).signed)
await h.screens([['In hand', 'In hand'], ['Fees', 'Mirror wills'], ['Admin', 'API keys'], ['Calls', 'Bo Day']], { start: '/?admin', publicPages: ['/?matter=' + A] })
await h.done()
