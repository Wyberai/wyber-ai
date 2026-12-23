import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let S, token, P, sam
const out = { cookie: '' }
const join_ = async (i, extra) => (await ok('/api/public/pupils', 'POST', { course: S.courses[i].id, weekday: 1, time: '16:15', name: 'Mo', contact: '1', email: 'mo@example.test', ...extra }, out)).token
const school = () => ok('/api/school')
const mine = () => ok('/api/public/pupil/' + token, 'GET', null, out)

await test('rooms and tutors limit a time', async () => {
  S = await ok('/api/public/school', 'GET', null, out)
  token = await join_(0)
  await join_(0)
  await refused(409, '/api/public/pupils', 'POST', { course: S.courses[0].id, weekday: 1, time: '16:15', name: 'x', contact: '1', email: 'x@example.test' }, out)
  await join_(1)
  const p = (await school()).pupils
  assert.deepEqual([new Set(p.map((x) => x.room)).size, new Set(p.map((x) => x.tutor)).size], [3, 3])
})
await test('groups share a room up to their size', async () => {
  for (let i = 0; i < 6; i++) await join_(6, { weekday: 2 })
  await refused(409, '/api/public/pupils', 'POST', { course: S.courses[6].id, weekday: 2, time: '16:15', name: 'x', contact: '1', email: 'x@example.test' }, out)
  assert.equal(new Set((await school()).pupils.filter((p) => p.weekday === 2).map((p) => p.room)).size, 1)
})
await test('register: trial free, then billed', async () => {
  sam = await h.staff()
  P = (await school()).pupils.find((p) => p.course === 'Guitar beginners').id
  await refused(409, `/api/pupils/${P}/mark`, 'POST', { date: '2027-03-15', mark: 'here' })
  assert.equal((await ok('/api/public/pupil/' + token, 'POST', { what: 'stay' }, out)).state, 'on')
  time = new Date('2027-03-30T09:00:00')
  for (const [date, mark] of [['2027-03-15', 'here'], ['2027-03-22', 'absent'], ['2027-03-29', 'cancelled']]) {
    const id = (await school()).pupils.find((p) => p.weekday === 1 && p.course === 'Guitar beginners').id
    P = id
    await ok(`/api/pupils/${P}/mark`, 'POST', { date, mark, practise: 'Scales' }, { cookie: sam })
  }
  await refused(400, '/api/bills', 'POST', { month: '2027-03' })
  time = new Date('2027-04-02T09:00:00')
  assert.equal((await ok('/api/bills', 'POST', { month: '2027-03' })).made, 1)
  assert.equal((await ok('/api/bills', 'POST', { month: '2027-03' })).made, 0)
  const b = (await school()).bills[0]
  assert.deepEqual([b.lessons, b.total], [1, 2400])
  await refused(409, `/api/pupils/${P}/mark`, 'POST', { date: '2027-03-22', mark: 'here' })
})
await test('show sign-up and MCP', async () => {
  await refused(409, '/api/public/pupil/' + token, 'POST', { what: 'show', piece: 'x' }, out)
  await ok('/api/settings', 'PATCH', { showdate: '2027-05-01' })
  const first = (await school()).pupils.find((p) => p.course === 'Guitar beginners' && p.state === 'on')
  assert.ok(first)
  const mcp = await h.mcp()
  assert.ok(!(await mcp('room_timetable', {})).content[0].text.includes('Mo"'))
})
await h.screens([['Bills', 'Make bills'], ['Show', 'Termly show'], ['Admin', 'Tutors'], ['Register', 'Monday']], { start: '/?admin', publicPages: ['/?pupil=' + token] })
await h.done()
