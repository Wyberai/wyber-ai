import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-08T08:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let T, token, sam
const out = { cookie: '' }
const slots = async (name, date) => (await ok(`/api/public/slots?treatment=${T[name]}&date=${date}`, 'GET', null, out)).slots
const book = (name, date, at, extra = {}) => ok('/api/public/visits', 'POST', { treatment: T[name], date, time: at, name: 'Jo', email: 'jo@example.test', worry: 'private fear', signals: ['Stop when I raise a hand', 'bogus'], ...extra }, out)

await test('two chairs, lunch, weekends and the held emergency time', async () => {
  T = Object.fromEntries((await ok('/api/public/practice', 'GET', null, out)).treatments.map((t) => [t.name, t.id]))
  assert.deepEqual(await slots('Check-up and clean', '2027-03-13'), [])
  const free = await slots('Check-up and clean', '2027-03-09')
  assert.ok(free.includes('09:00') && !free.includes('12:00') && !free.includes('16:30'))
  assert.deepEqual(await slots('Check-up and clean', '2027-03-08'), [])
  assert.ok((await slots('Emergency slot', '2027-03-08')).includes('14:00'))
  await book('White fillings', '2027-03-09', '14:00')
  assert.ok(!(await slots('White fillings', '2027-03-09')).includes('14:00'))
  assert.ok((await slots('Emergency slot', '2027-03-09')).includes('14:00'))
  token = (await book('Check-up and clean', '2027-03-10', '09:00')).token
  await book('Check-up and clean', '2027-03-10', '09:00', { email: 'b@example.test' })
  await refused(409, '/api/public/visits', 'POST', { treatment: T['Check-up and clean'], date: '2027-03-10', time: '09:15', name: 'x', email: 'x@example.test' }, out)
})
await test('confirm, seen, recall', async () => {
  sam = await h.staff()
  const d = await ok('/api/diary?date=2027-03-10', 'GET', null, { cookie: sam })
  const v = d.day.find((x) => x.email === 'jo@example.test')
  assert.deepEqual([v.signals, d.asked.length], [['Stop when I raise a hand'], 3])
  await refused(409, `/api/visits/${v.id}`, 'POST', { what: 'seen' })
  await ok(`/api/visits/${v.id}`, 'POST', { what: 'confirm' }, { cookie: sam })
  await refused(409, `/api/visits/${v.id}`, 'POST', { what: 'seen' })
  assert.equal((await ok('/api/public/visit/' + token, 'GET', null, out)).state, 'confirmed')
  time = new Date('2027-03-10T10:00:00')
  await ok(`/api/visits/${v.id}`, 'POST', { what: 'seen' })
  time = new Date('2027-09-01T10:00:00')
  assert.deepEqual((await ok('/api/diary')).recalls.map((r) => r.email), ['jo@example.test'])
  time = new Date('2027-03-10T10:00:00')
})
await test('cancel online only with a day to spare', async () => {
  const t = (await book('Night guard', '2027-03-12', '09:00')).token
  assert.equal((await ok(`/api/public/visit/${t}/cancel`, 'POST', {}, out)).state, 'cancelled')
  const late = (await book('Night guard', '2027-03-11', '09:00')).token
  await refused(409, `/api/public/visit/${late}/cancel`, 'POST', {}, out)
})
await test('MCP keeps worries out', async () => { const mcp = await h.mcp(); const t = (await mcp('day_list', { date: '2027-03-10' })).content[0].text; assert.ok(t.includes('Jo') && !t.includes('private fear') && !t.includes('@')) })
await h.screens([['To confirm', 'To confirm'], ['Treatments', 'Crown fitting'], ['Admin', 'API keys'], ['Diary', 'Diary']], { start: '/?admin', publicPages: ['/?visit=' + token] })
await h.done()
