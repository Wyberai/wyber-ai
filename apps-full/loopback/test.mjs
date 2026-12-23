import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build)
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let a, b
const get = (i) => ok('/api/ideas/' + i)
const mail = async () => (await ok('/api/outbox')).length

await test('a public suggestion stays hidden until approved', async () => {
  await ok('/api/public/ideas', 'POST', { title: 'Alpha', email: 'u1@example.test' }, out)
  a = (await ok('/api/ideas'))[0].id
  assert.equal((await ok('/api/public/board', 'GET', null, out)).ideas.length, 0)
  await refused(404, `/api/public/ideas/${a}/vote`, 'POST', { email: 'x@example.test' }, out)
  await ok('/api/ideas/' + a, 'PATCH', { public: true })
})
await test('one vote a person, weighted by what they pay', async () => {
  await ok(`/api/public/ideas/${a}/vote`, 'POST', { email: 'u1@example.test' }, out)
  assert.equal((await get(a)).votes, 1)
  await ok('/api/customers', 'POST', { email: 'u1@example.test', company: 'Big', monthly: 90000 })
  const x = await get(a)
  assert.equal(x.value, 90000); assert.equal(x.score, 33.3)
  const board = await ok('/api/public/board', 'GET', null, out)
  assert.ok(!JSON.stringify(board).includes('@') && !JSON.stringify(board).includes('90000'))
})
await test('merging moves votes without doubling', async () => {
  b = (await ok('/api/ideas', 'POST', { title: 'Beta', email: 'u1@example.test' })).id
  await ok(`/api/ideas/${b}/vote`, 'POST', { email: 'u2@example.test' })
  await ok(`/api/ideas/${b}/merge`, 'POST', { into: a })
  assert.equal((await get(a)).votes, 2)
  assert.equal((await ok('/api/ideas')).length, 1)
  await refused(409, `/api/ideas/${b}/merge`, 'POST', { into: a })
})
await test('everyone who asked is told once; releases are listed', async () => {
  await refused(400, '/api/ideas/' + a, 'PATCH', { stage: 'declined' })
  const before = await mail()
  await ok('/api/ideas/' + a, 'PATCH', { stage: 'released', reply: 'It is live' })
  assert.equal(await mail(), before + 2)
  await ok('/api/ideas/' + a, 'PATCH', { stage: 'released' })
  assert.equal(await mail(), before + 2)
  await refused(409, `/api/public/ideas/${a}/vote`, 'POST', { email: 'u3@example.test' }, out)
  assert.equal((await ok('/api/public/board', 'GET', null, out)).releases.length, 1)
})
await test('staff see demand but not the price list', async () => { const as = { cookie: await h.staff() }; assert.ok((await ok('/api/ideas', 'GET', null, as)).length); await refused(403, '/api/customers', 'GET', null, as) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('ideas', {})).isError) })
await h.screens([['Roadmap', 'released'], ['Customers', 'Big'], ['Settings', 'Webhooks'], ['Demand', 'Public board']], { publicPages: ['/?board'] })
await h.done()
