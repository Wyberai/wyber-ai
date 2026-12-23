import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let m1, m2, a, b, pair
const prog = () => ok('/api/programme')
const join = (name, role, t, extra) => ok('/api/public/join', 'POST', { name, role, topics: t, email: name + '@example.test', about: 'x', ...extra }, out)
const me = (who, body, status) => (status ? refused(status, '/api/public/me/' + who.token, 'POST', body, out) : ok('/api/public/me/' + who.token, 'POST', body, out))

await test('suggestions rank shared topics and respect capacity', async () => {
  await join('M1', 'mentor', 'Careers, Finance', { capacity: 1 }); await join('M2', 'mentor', 'careers', { capacity: 2 })
  await join('A', 'mentee', 'finance, careers'); await join('B', 'mentee', 'careers')
  ;[a, b, m1, m2] = (await prog()).members
  assert.deepEqual((await ok(`/api/members/${a.id}/suggestions`)).map((s) => s.name), ['M1', 'M2'])
  await ok('/api/pairs', 'POST', { mentee: a.id, mentor: m1.id })
  assert.deepEqual((await ok(`/api/members/${b.id}/suggestions`)).map((s) => s.name), ['M2'])
  await refused(409, '/api/pairs', 'POST', { mentee: b.id, mentor: m1.id })
  await refused(409, '/api/pairs', 'POST', { mentee: a.id, mentor: m2.id })
  pair = (await prog()).pairs[0].id
})
await test('either side logs a meeting once; notes stay private', async () => {
  await me(b, { pair, action: 'intro' }, 404)
  await me(a, { pair, action: 'meeting', date: '2027-03-02', minutes: 60 }, 400)
  await me(a, { pair, action: 'meeting', date: '2027-03-01', minutes: 60, note: 'secret worry' })
  await me(m1, { pair, action: 'meeting', date: '2027-03-01', minutes: 60 }, 409)
  const theirs = await ok('/api/public/me/' + m1.token, 'GET', null, out)
  assert.ok(!JSON.stringify(theirs).includes('secret'))
  assert.ok(!JSON.stringify(await prog()).includes('secret'))
})
await test('quiet pairs are found and nudged', async () => {
  time = new Date('2027-05-01T09:00:00')
  assert.equal((await prog()).stats.quiet, 1)
  assert.equal((await ok('/api/nudge', 'POST', {})).nudged, 1)
})
await test('a closed pairing cannot be added to, and is not suggested again', async () => {
  await ok(`/api/pairs/${pair}/end`, 'POST', {})
  await me(a, { pair, action: 'goal', goal: 'x' }, 409)
  assert.deepEqual((await ok(`/api/members/${a.id}/suggestions`)).map((s) => s.name), ['M2'])
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('pairs', {})).content[0].text; assert.ok(!t.includes(a.token) && !t.includes('secret')) })
await h.screens([['People', 'M2'], ['Settings', 'Webhooks'], ['Pairs', 'Active pairs']], { publicPages: ['/?join', '/?me=' + a.token] })
await h.done()
