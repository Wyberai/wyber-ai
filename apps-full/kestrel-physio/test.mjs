import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let C, token, P, sam
const out = { cookie: '' }
const body = (s, extra) => ({ treatment: C.treatments[0].id, date: s.date, time: s.time, physio: s.physio, name: 'Jo', goal: 'Run', phone: '1', email: 'jo@example.test', ...extra })
const mine = () => ok('/api/public/patient/' + token, 'GET', null, out)
const act = (b) => ok('/api/public/patient/' + token, 'POST', b, out)

await test('two physios, one booking each time', async () => {
  C = await ok('/api/public/clinic', 'GET', null, out)
  const [a, b] = C.slots
  assert.deepEqual([a.time, b.time, a.physio === b.physio], ['08:30', '08:30', false])
  token = (await ok('/api/public/patients', 'POST', body(a), out)).token
  await refused(409, '/api/public/patients', 'POST', body(a), out)
  await ok('/api/public/patients', 'POST', body(b, { name: 'Bea' }), out)
})
await test('three exercises at most', async () => {
  sam = await h.staff()
  P = (await ok('/api/diary', 'GET', null, { cookie: sam })).patients.find((p) => p.name === 'Jo').id
  const add = { name: 'Bridge', how: 'Lift hips', sets: '3 x 10' }
  for (let i = 0; i < 3; i++) await ok(`/api/patients/${P}/exercises`, 'POST', add, { cookie: sam })
  await refused(409, `/api/patients/${P}/exercises`, 'POST', add)
  const e = (await mine()).exercises
  await ok(`/api/exercises/${e[2].id}/stop`, 'POST', {})
  assert.equal((await mine()).exercises.length, 2)
})
await test('daily log shows adherence and pain', async () => {
  const e = (await mine()).exercises.map((x) => x.id)
  await act({ what: 'log', done: e, pain: 7 })
  await act({ what: 'log', done: e, pain: 6 })
  time = new Date('2027-03-11T09:00:00')
  const v = await act({ what: 'log', done: [e[0], 'x'], pain: 2 })
  assert.deepEqual([v.progress.full_days, v.progress.logged_days, v.progress.pain.length, v.logged.done], [1, 2, 2, e[0]])
  await refused(400, '/api/public/patient/' + token, 'POST', { what: 'log', done: [], pain: 11 }, out)
})
await test('notes stay with staff; cancel needs a day', async () => {
  const s = (await mine()).sessions[0]
  await refused(409, '/api/public/patient/' + token, 'POST', { what: 'cancel', session: s.id }, out)
  await ok(`/api/sessions/${s.id}`, 'POST', { state: 'seen', note: 'Stiff lumbar' }, { cookie: sam })
  assert.ok(!JSON.stringify(await mine()).includes('Stiff'))
  assert.equal((await ok(`/api/patients/${P}`)).notes[0].note, 'Stiff lumbar')
  const n = (await mine()).slots.at(-1)
  const v = await act({ what: 'book', treatment: C.treatments[1].id, date: n.date, time: n.time, physio: n.physio })
  await act({ what: 'cancel', session: v.sessions.find((x) => x.state === 'booked').id })
  const mcp = await h.mcp()
  assert.ok(!(await mcp('clinic_diary', {})).content[0].text.includes('Jo'))
})
await h.screens([['Patients', 'Bea'], ['Admin', 'Physios'], ['Diary', 'Bea']], { start: '/?admin', publicPages: ['/?me=' + token] })
await h.done()
