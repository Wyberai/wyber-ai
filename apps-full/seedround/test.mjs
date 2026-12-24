import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let a, b, token, doc
const move = (id, body) => ok(`/api/investors/${id}/move`, 'POST', body)

await test('live conversations need a next step; commitments an amount', async () => {
  a = (await ok('/api/investors', 'POST', { name: 'A', email: 'a@example.test' })).id
  b = (await ok('/api/investors', 'POST', { name: 'B', email: 'b@example.test' })).id
  await refused(409, '/api/investors', 'POST', { name: 'A2', email: 'a@example.test' })
  await refused(400, `/api/investors/${a}/move`, 'POST', { stage: 'meeting' })
  await move(a, { stage: 'meeting', next: 'Call', nextOn: '2027-03-05' })
  await refused(400, `/api/investors/${a}/move`, 'POST', { stage: 'committed' })
  await move(a, { stage: 'committed', amount: 25000000 })
  await move(b, { stage: 'diligence', amount: 10000000, next: 'Refs', nextOn: '2027-03-02' })
})
await test('round, dilution and late follow-ups', async () => {
  const r = await ok('/api/round')
  assert.equal(r.committed, 25000000); assert.equal(r.inDiligence, 10000000); assert.equal(r.dilution, 14.3)
  time = new Date('2027-03-20T09:00:00')
  const rows = await ok('/api/investors')
  const x = rows.find((i) => i.id === b)
  assert.ok(x.late && x.cold)
})
await test('data room: only with access, and views are recorded', async () => {
  await ok('/api/documents', 'POST', { name: 'Deck', link: 'https://example.test/d' })
  doc = (await ok('/api/documents'))[0].id
  token = (await ok('/api/investors/' + a)).token
  const shut = await ok('/api/public/room/' + token, 'GET', null, out)
  assert.equal(shut.documents.length, 0)
  await refused(403, '/api/public/room/' + token, 'POST', { document: doc }, out)
  await ok(`/api/investors/${a}/access`, 'POST', { on: true })
  assert.equal((await ok('/api/public/room/' + token, 'POST', { document: doc }, out)).link, 'https://example.test/d')
  assert.equal((await ok('/api/investors/' + a)).seen[0].name, 'Deck')
})
await test('updates go once, and people can stop them', async () => {
  const u = (await ok('/api/updates', 'POST', { title: 'March', body: 'Good month' })).id
  await ok('/api/public/room/' + token, 'POST', { stop: true }, out)
  const as = { cookie: await h.staff() }
  await refused(403, `/api/updates/${u}/send`, 'POST', {}, as)
  assert.equal((await ok(`/api/updates/${u}/send`, 'POST', {})).recipients, 1)
  await refused(409, `/api/updates/${u}/send`, 'POST', {})
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('pipeline', {})).content[0].text.includes(token)) })
await h.screens([['Updates', 'Good month'], ['Data room', 'Deck'], ['Settings', 'Webhooks'], ['Pipeline', 'committed of']], { publicPages: ['/?room=' + token] })
await h.done()
