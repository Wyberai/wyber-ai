import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, addClock } from './app.mjs'

let clock = new Date('2027-03-01T19:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
const after = (s) => { clock = new Date(clock.getTime() + s * 1000) }
let sid
const sheet = () => ok('/api/shows/' + sid)
const go = async () => ok(`/api/shows/${sid}/go`, 'POST', { expect: (await sheet()).live_cue })

await test('planned times follow the running order', async () => {
  assert.equal(addClock('23:59', 120), '00:01')
  sid = (await ok('/api/shows', 'POST', { title: 'Gig', date: '2027-03-01', start: '19:30', curfew: '19:45' })).id
  for (const [label, seconds] of [['Intro', 60], ['Set', 600], ['Outro', 60]]) await ok(`/api/shows/${sid}/cues`, 'POST', { dept: 'stage', label, seconds })
  let s = await sheet()
  assert.deepEqual(s.cues.map((c) => c.at), ['19:30', '19:31', '19:41'])
  await ok(`/api/cues/${s.cues[2].id}/move`, 'POST', { by: -1 })
  assert.deepEqual((await sheet()).cues.map((c) => c.label), ['Intro', 'Outro', 'Set'])
  await ok(`/api/cues/${s.cues[2].id}/move`, 'POST', { by: 1 })
})
await test('GO fires once and the sheet locks while live', async () => {
  await go()
  const s = await sheet()
  await refused(409, `/api/shows/${sid}/go`, 'POST', { expect: null })
  await refused(409, `/api/shows/${sid}/cues`, 'POST', { dept: 'sound', label: 'x', seconds: 1 })
  await refused(409, '/api/cues/' + s.cues[1].id, 'DELETE')
})
await test('running late moves the finish and warns about curfew', async () => {
  after(600); await go()
  const s = await sheet()
  assert.equal(s.drift, 540); assert.equal(s.finish, '19:51'); assert.equal(s.over, 6)
  assert.equal(s.cues[0].ran, 600)
})
await test('ending, reset and copy', async () => {
  await go(); await go()
  assert.ok((await sheet()).ended)
  await refused(409, `/api/shows/${sid}/go`, 'POST', { expect: null })
  const nid = (await ok(`/api/shows/${sid}/copy`, 'POST', { date: '2027-04-01' })).id
  assert.equal((await ok('/api/shows/' + nid)).cues.length, 3)
  await ok(`/api/shows/${sid}/reset`, 'POST', {})
  assert.equal((await sheet()).cues[0].ran, null)
})
let token
await test('the board is read-only and crew cannot reset', async () => {
  token = (await sheet()).token
  await ok(`/api/shows/${sid}/calls`, 'POST', { name: 'Jo', role: 'SM', time: '17:00' })
  const b = await ok('/api/public/board/' + token, 'GET', null, { cookie: '' })
  assert.equal(b.calls[0].name, 'Jo'); assert.ok(!('token' in b))
  const as = { cookie: await h.staff() }
  await refused(403, `/api/shows/${sid}/reset`, 'POST', {}, as)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('running_order', { id: sid })).content[0].text.includes(token)) })
await h.screens([['Settings', 'Webhooks'], ['Shows', 'Gig']], { publicPages: [] })
await h.done()
