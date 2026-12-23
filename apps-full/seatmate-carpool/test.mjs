import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// Monday 1 March 2027.
let time = new Date('2027-03-01T07:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let d_, p1, p2, R
const join = async (n) => (await ok('/api/public/join', 'POST', { name: n, email: n + '@example.test', area: 'North' }, out)).token
const me = (t) => ok('/api/public/me/' + t, 'GET', null, out)
const act = (t, body, status) => (status ? refused(status, '/api/public/me/' + t, 'POST', body, out) : ok('/api/public/me/' + t, 'POST', body, out))

await test('offer a run; seats are counted by day', async () => {
  d_ = await join('dee'); p1 = await join('pat'); p2 = await join('sam')
  await act(d_, { action: 'offer', days: [0, 1, 2], leaves: '08:00', returns: '07:00', seats: 1, share: 300 }, 400)
  await act(d_, { action: 'offer', days: [0, 1, 2], leaves: '08:00', returns: '17:00', seats: 1, share: 300 })
  R = (await me(p1)).runs[0].id
  await act(p1, { action: 'ask', run: R, days: [4] }, 400)
  await act(p1, { action: 'ask', run: R, days: [0, 1] })
  await act(p2, { action: 'ask', run: R, days: [1, 2] })
})
await test('driver accepts; a clash cannot be accepted', async () => {
  const [a, b] = (await me(d_)).mine.riders
  await act(p1, { action: 'accept', rider: a.id }, 409)
  await act(d_, { action: 'accept', rider: a.id })
  await act(d_, { action: 'accept', rider: b.id }, 409)
  assert.equal((await me(p2)).runs[0].stage, 'almost full')
  assert.ok((await me(p1)).riding[0].driver_email)
  assert.equal((await me(p2)).riding[0].driver_email, null)
  assert.ok(!JSON.stringify(await ok('/api/public/runs', 'GET', null, out)).includes('dee'))
})
await test('fuel adds up, less days off', async () => {
  await act(p1, { action: 'skip', run: R, date: '2027-03-02' })
  await act(p1, { action: 'skip', run: R, date: '2027-03-03' }, 400)
  await act(d_, { action: 'skip', run: R, date: '2027-03-08' })
  time = new Date('2027-03-10T07:00:00')
  const r = (await me(p1)).riding[0]
  assert.deepEqual([r.travelled, r.amount], [2, 600])
  assert.equal((await me(d_)).mine.riders[0].amount, 600)
})
await test('domain restriction and removal', async () => {
  await ok('/api/settings', 'PATCH', { domain: 'firm.test' })
  await refused(403, '/api/public/join', 'POST', { name: 'x', email: 'x@other.test', area: 'a' }, out)
  const r = await ok('/api/public/join', 'POST', { name: 'y', email: 'y@firm.test', area: 'a' }, out)
  assert.equal(r.token, undefined)
  const p = (await ok('/api/overview')).people.find((x) => x.name === 'sam')
  await ok(`/api/people_/${p.id}/remove`, 'POST', {})
  await refused(404, '/api/public/me/' + p2, 'GET', null, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('lifts', {})).content[0].text.includes('example.test')) })
await h.screens([['Colleagues', 'Driving'], ['Settings', 'Webhooks'], ['Lifts', 'Seats shared']], { publicPages: ['/?join', '/?me=' + p1] })
await h.done()
