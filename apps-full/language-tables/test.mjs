import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// Monday 1 March 2027.
let time = new Date('2027-03-01T09:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let T, a, b, c
const join = async (n) => (await ok('/api/public/join', 'POST', { name: n, email: n + '@example.test', speaks: 'x', learning: 'y' }, out)).token
const me = (t) => ok('/api/public/me/' + t, 'GET', null, out)
const act = (t, body, status) => (status ? refused(status, '/api/public/me/' + t, 'POST', body, out) : ok('/api/public/me/' + t, 'POST', body, out))
const sit = (t, date, status) => act(t, { action: 'sit', table: T, date }, status)
const org = () => ok('/api/organise')

await test('tables meet weekly; cafe cannot be double booked', async () => {
  const body = { language: 'Spanish', level: 'Beginner', weekday: 2, time: '18:30', cafe: 'Norte', host: 'P', seats: 2 }
  await ok('/api/tables', 'POST', body)
  await refused(409, '/api/tables', 'POST', body)
  const t = (await ok('/api/public/tables', 'GET', null, out)).tables[0]
  T = t.id
  assert.deepEqual(t.meetings.map((m) => m.date), ['2027-03-02', '2027-03-09', '2027-03-16'])
})
await test('full table has a list that moves up', async () => {
  a = await join('ann'); b = await join('bob'); c = await join('cat')
  await sit(a, '2027-03-02'); await sit(b, '2027-03-02'); await sit(c, '2027-03-02')
  await sit(c, '2027-03-02', 409)
  await sit(c, '2027-03-03', 400)
  assert.equal((await me(c)).seats[0].state, 'waiting')
  await act(a, { action: 'leave', seat: (await me(a)).seats[0].id })
  assert.equal((await me(c)).seats[0].state, 'going')
  assert.ok(!JSON.stringify(await ok('/api/public/tables', 'GET', null, out)).includes('ann'))
})
await test('calling a meeting off', async () => {
  await sit(a, '2027-03-09')
  await ok(`/api/tables/${T}/cancel`, 'POST', { date: '2027-03-09', why: 'closed' })
  assert.ok(!(await me(a)).seats.some((s) => s.date === '2027-03-09'))
  await sit(a, '2027-03-09', 409)
})
await test('repeat no-shows are paused until cleared', async () => {
  await ok('/api/settings', 'PATCH', { strikesAllowed: '1' })
  const s = (await me(b)).seats[0]
  await refused(409, `/api/seats/${s.id}/mark`, 'POST', { came: false })
  time = new Date('2027-03-02T20:00:00')
  await ok(`/api/seats/${s.id}/mark`, 'POST', { came: false })
  await sit(b, '2027-03-16', 403)
  const m = (await org()).members.find((x) => x.name === 'bob')
  await ok(`/api/members/${m.id}/clear`, 'POST', {})
  await sit(b, '2027-03-16')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('tables', { language: 'Spanish' })).content[0].text.includes('Norte')) })
await h.screens([['Members', 'Learning'], ['New table', 'Host'], ['Settings', 'Webhooks'], ['Tables', 'Norte']], { publicPages: ['/?tables', '/?me=' + b] })
await h.done()
