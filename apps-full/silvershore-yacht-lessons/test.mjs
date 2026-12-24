import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, C
const out = { cookie: '' }
const body = (name, course = C[0].id) => ({ course, name, phone: '1', kin: 'k', swim: true, email: `${name}@example.test` })
const join = async (name, course) => (await ok('/api/public/students', 'POST', body(name, course), out)).token
const see = () => ok('/api/public/log/' + token, 'GET', null, out)
const harbour = () => ok('/api/harbour')
const act = (i, b) => ok(`/api/courses/${C[i].id}`, 'POST', b, { cookie: sam })

await test('four a boat, swimmers only', async () => {
  C = (await ok('/api/public/school', 'GET', null, out)).courses
  await refused(400, '/api/public/students', 'POST', { ...body('x'), swim: false }, out)
  token = await join('Ann')
  for (const n of ['B', 'C', 'D']) await join(n)
  await refused(409, '/api/public/students', 'POST', body('E'), out)
})
await test('the logbook gates the skipper course', async () => {
  const skipper = C.find((c) => c.kind === 'Day skipper').id
  await refused(409, '/api/public/log/' + token, 'POST', { course: skipper }, out)
  assert.deepEqual((await see()).courses.find((c) => c.kind === 'Day skipper').needs, ['5 more days', '100 more miles'])
  const crew = C.find((c) => c.kind === 'Competent crew').id
  await ok('/api/public/log/' + token, 'POST', { course: crew }, out)
})
await test('weather moves the date and keeps the place', async () => {
  sam = await h.staff()
  await refused(409, `/api/courses/${C[0].id}`, 'POST', { what: 'weather', start: C[2].start, why: 'Gale' })
  await act(0, { what: 'weather', start: '2027-03-26', why: 'Gale' })
  assert.ok((await see()).places[0].note.includes('Gale'))
})
await test('signed off, miles count, then skipper', async () => {
  await refused(409, `/api/courses/${C[1].id}`, 'POST', { what: 'complete', miles: 120 })
  time = new Date('2027-04-05T17:00:00')
  const p = (await harbour()).courses.find((c) => c.id === C[1].id).people
  await act(1, { what: 'complete', miles: 120, night: 2, passed: [p[0].id] })
  const v = await see()
  assert.deepEqual([v.totals, v.places.find((x) => x.kind === 'Competent crew').passed], [{ days: 5, miles: 120, night: 2 }, 1])
  await ok('/api/public/log/' + token, 'POST', { course: C[3].id }, out)
  await ok('/api/courses', 'POST', { kind: 'Taster sail', boat: 'Kittiwake', start: '2027-06-01' }, { cookie: sam })
  const next = (await ok('/api/public/school', 'GET', null, out)).courses.find((c) => c.start === '2027-06-01').id
  token = await join('Zed', next)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('sailing_dates', {})).content[0].text; assert.ok(t.includes('Taster sail') && !t.includes('Ann')) })
await h.screens([['Students', 'Zed'], ['Admin', 'API keys'], ['Courses', 'Taster sail']], { start: '/?admin', publicPages: ['/?log=' + token] })
await h.done()
