import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const out = { cookie: '' }
let sid, token
const book = (extra, o) => ok('/api/lessons', 'POST', { studentId: sid, date: '2027-03-01', time: '16:00', minutes: 60, ...extra }, o)
const week = async (from, o) => (await ok('/api/week?from=' + from, 'GET', null, o)).lessons

await test('a series books whole or not at all', async () => {
  sid = (await ok('/api/students', 'POST', { name: 'Sam', parent: 'P', email: 'p@example.test', subject: 'Maths', rate: 4000 })).id
  await book({ date: '2027-03-15' })
  await refused(409, '/api/lessons', 'POST', { studentId: sid, date: '2027-03-01', time: '16:30', minutes: 60, weeks: 4 })
  assert.equal((await week('2027-03-01')).length, 0)
  assert.equal((await book({ weeks: 2 })).booked, 2)
})
await test('notes mark it taught and charge once', async () => {
  const [l] = await week('2027-03-01')
  await ok(`/api/lessons/${l.id}/finish`, 'POST', { notes: 'Fractions', private: 'tired' })
  await ok(`/api/lessons/${l.id}/finish`, 'POST', { notes: 'Fractions again' })
  assert.equal((await ok('/api/students'))[0].balance, 4000)
  await refused(403, `/api/lessons/${l.id}/finish`, 'POST', { notes: 'x' }, as)
  const later = (await week('2027-03-08'))[0]
  await refused(409, `/api/lessons/${later.id}/finish`, 'POST', { notes: 'x' })
})
await test('late cancellations are charged, early ones are not', async () => {
  token = (await ok('/api/students/' + sid)).token
  time = new Date('2027-03-08T09:00:00')
  const page = await ok('/api/public/family/' + token, 'GET', null, out)
  assert.ok(!JSON.stringify(page).includes('tired'))
  await ok('/api/public/family/' + token, 'POST', { lesson: page.upcoming[0].id }, out)
  await ok('/api/public/family/' + token, 'POST', { lesson: page.upcoming[1].id }, out)
  assert.equal((await ok('/api/public/family/' + token, 'GET', null, out)).balance, 8000)
})
await test('payments and stopping', async () => {
  await ok(`/api/students/${sid}/pay`, 'POST', { amount: 8000, method: 'bank' })
  assert.equal((await ok('/api/students'))[0].balance, 0)
  await book({ date: '2027-03-29' })
  await ok(`/api/students/${sid}/active`, 'POST', { on: false })
  assert.equal((await week('2027-03-29'))[0].state, 'cancelled')
  await refused(409, '/api/lessons', 'POST', { studentId: sid, date: '2027-04-01', time: '10:00', minutes: 60 })
})
await test('tutors see their own lessons and no money', async () => {
  assert.equal((await week('2027-03-01', as)).length, 0)
  assert.ok(!('balance' in (await ok('/api/students', 'GET', null, as))[0]))
  await refused(403, '/api/students/' + sid, 'GET', null, as)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('students', {})).content[0].text.includes(token)) })
await h.screens([['Students', 'Sam'], ['Settings', 'Webhooks'], ['Week', 'Book lessons']], { publicPages: ['/?family=' + token] })
await h.done()
