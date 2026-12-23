import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, best } from './app.mjs'

// A Monday.
let time = new Date('2027-03-08T06:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let S, B, A, sam
const out = { cookie: '' }
const trial = async (name) => (await ok('/api/public/trial', 'POST', { name, email: `${name}@example.test` }, out)).token
const act = (t, body) => ok('/api/public/lifter/' + t, 'POST', body, out)
const book = (t, s) => act(t, { what: 'book', class: s.id, date: s.date })
const id = async (name) => (await ok('/api/gym')).lifters.find((l) => l.name === name).id
const mark = async (name, what) => ok(`/api/lifters/${await id(name)}`, 'POST', { what })

await test('one free class, barbells after a check', async () => {
  const c = await ok('/api/public/club', 'GET', null, out)
  S = c.sessions.find((s) => s.name === 'Foundations'); B = c.sessions.find((s) => s.barbell)
  A = await trial('ann')
  await refused(409, '/api/public/trial', 'POST', { name: 'x', email: 'ann@example.test' }, out)
  await refused(409, '/api/public/lifter/' + A, 'POST', { what: 'book', class: B.id, date: B.date }, out)
  await book(A, S)
  const other = c.sessions.find((s) => !s.barbell && s.name !== 'Foundations')
  await refused(409, '/api/public/lifter/' + A, 'POST', { what: 'book', class: other.id, date: other.date }, out)
  sam = await h.staff()
  await ok(`/api/lifters/${await id('ann')}`, 'POST', { what: 'check' }, { cookie: sam })
  await mark('ann', 'join')
  assert.equal((await book(A, B)).booked.length, 2)
})
await test('sign up and book in one go', async () => {
  const t = (await ok('/api/public/trial', 'POST', { name: 'dee', email: 'dee@example.test', class: S.id, date: S.date }, out)).token
  assert.equal((await ok('/api/public/lifter/' + t, 'GET', null, out)).booked.length, 1)
})
await test('ten places, then a list that moves up', async () => {
  const cls = (await ok('/api/gym')).sessions.find((s) => s.id === B.id && s.date === B.date)
  await ok(`/api/classes/${B.id}`, 'POST', { coach: 'Kit', cap: 1 })
  const C = await trial('cat')
  await mark('cat', 'check'); await mark('cat', 'join')
  const v = await book(C, B)
  assert.equal(v.booked[0].state, 'wait')
  assert.equal(cls.cap, 10)
  const mine = (await ok('/api/public/lifter/' + A, 'GET', null, out)).booked.find((b) => b.name === B.name)
  await act(A, { what: 'cancel', place: mine.id })
  assert.equal((await ok('/api/public/lifter/' + C, 'GET', null, out)).booked[0].state, 'in')
  assert.ok((await ok('/api/outbox')).some((m) => m.subject.startsWith('You are in')))
})
await test('late cancel is refused; lifts are estimated', async () => {
  time = new Date('2027-03-08T05:30:00')
  const mine = (await ok('/api/public/lifter/' + A, 'GET', null, out)).booked[0]
  await refused(409, '/api/public/lifter/' + A, 'POST', { what: 'cancel', place: mine.id }, out)
  time = new Date('2027-03-08T06:00:00')
  assert.equal(best(100, 5), 116.5)
  await act(A, { what: 'lift', lift: 'Squat', kg: 100, reps: 5 })
  const v = await act(A, { what: 'lift', lift: 'Squat', kg: 120, reps: 1 })
  assert.deepEqual(v.bests, [{ name: 'Squat', value: 120 }])
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('club_week', {})).content[0].text; assert.ok(t.includes('Olympic') && !t.includes('ann')) })
await h.screens([['Lifters', 'ann'], ['Admin', 'Monthly fee'], ['Classes', 'Barbell hour']], { start: '/?admin', publicPages: ['/?lifter=' + A] })
await h.done()
