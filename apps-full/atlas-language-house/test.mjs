import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, levelFor } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let S, token, C, sam
const out = { cookie: '' }
const sign = async (name, can = [], language = 'Spanish') => (await ok('/api/public/learners', 'POST', { name, language, can, email: `${name}@example.test` }, out)).token
const act = (t, b) => ok('/api/public/learner/' + t, 'POST', b, out)
const mine = () => ok('/api/public/learner/' + token, 'GET', null, out)
const house = () => ok('/api/house')

await test('level check decides what fits', async () => {
  assert.deepEqual([levelFor(0), levelFor(2), levelFor(3)], ['New', 'Getting by', 'Comfortable'])
  S = await ok('/api/public/school', 'GET', null, out)
  C = S.classes.find((c) => c.language === 'Spanish' && c.level === 'New')
  token = await sign('ana')
  assert.deepEqual((await mine()).classes.map((c) => c.name), ['Beginner evenings'])
  const other = S.classes.find((c) => c.language === 'French')
  await refused(409, '/api/public/learner/' + token, 'POST', { what: 'join', class: other.id }, out)
  await refused(409, '/api/public/learners', 'POST', { name: 'x', language: 'Spanish', email: 'ana@example.test' }, out)
  assert.equal((await ok('/api/public/learner/' + (await sign('bo', [0, 0, 0])), 'GET', null, out)).level, 'Getting by')
})
await test('eight seats then a waiting list', async () => {
  await act(token, { what: 'join', class: C.id })
  const rest = []
  for (let i = 0; i < 8; i++) { const t = await sign('s' + i); rest.push(t); if (i < 7) await act(t, { what: 'join', class: C.id }) }
  const last = await act(rest[7], { what: 'join', class: C.id })
  assert.equal(last.classes[0].mine.state, 'wait')
  await act(rest[0], { what: 'leave', class: C.id })
  assert.equal((await ok('/api/public/learner/' + rest[7], 'GET', null, out)).classes[0].mine.state, 'in')
})
await test('register counts speaking', async () => {
  sam = await h.staff()
  const c = (await house()).classes.find((x) => x.id === C.id)
  const ana = c.people.find((p) => p.name === 'ana')
  await refused(409, `/api/classes/${C.id}/register`, 'POST', { date: C.starts, rows: [] })
  time = new Date(C.starts + 'T21:00:00')
  await ok(`/api/classes/${C.id}/register`, 'POST', { date: C.starts, rows: [{ learner: ana.id, here: true, spoke: 4 }] }, { cookie: sam })
  await ok(`/api/classes/${C.id}/register`, 'POST', { date: C.starts, rows: [{ learner: ana.id, here: true, spoke: 6 }] }, { cookie: sam })
  assert.deepEqual((await mine()).history.map((x) => x.spoke), [6])
  await refused(403, `/api/places/${ana.place}/paid`, 'POST', {}, { cookie: sam })
  await ok(`/api/places/${ana.place}/paid`, 'POST', {})
  assert.equal((await mine()).classes[0].mine.paid, 1)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('open_classes', {})).content[0].text; assert.ok(t.includes('Japanese') && !t.includes('@')) })
await h.screens([['Learners', 'ana'], ['Admin', 'API keys'], ['Classes', 'Beginner evenings']], { start: '/?admin', publicPages: ['/?me=' + token] })
await h.done()
