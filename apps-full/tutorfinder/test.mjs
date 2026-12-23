import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T17:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let ada, ben, fam, tutorLink
const agency = () => ok('/api/agency')
const match = (q) => ok('/api/public/match?' + new URLSearchParams({ subject: 'Maths', level: 'secondary', ...q }), 'GET', null, out)
const tutor = (name, extra) => ok('/api/tutors', 'POST', { name, email: name + '@example.test', subjects: 'Maths', levels: 'secondary', days: 'Mon', rate: 4000, pay: 2500, places: 1, ...extra })
const ask = (tid, child, status) => { const body = { tutor: tid, child, parent: 'P', email: 'p@example.test', subject: 'Maths', level: 'secondary', day: 'Mon' }; return status ? refused(status, '/api/public/request', 'POST', body, out) : ok('/api/public/request', 'POST', body, out) }

await test('only checked tutors are offered, ranked with reasons', async () => {
  await tutor('Ada'); await tutor('Ben', { days: 'Tue', rate: 3000 })
  assert.equal((await match({})).matches.length, 0)
  ;[ada, ben] = (await agency()).tutors.map((t) => t.id)
  await refused(409, '/api/public/request', 'POST', { tutor: ada }, out)
  for (const t of [ada, ben]) await ok(`/api/tutors/${t}/check`, 'POST', { ref: 'X1' })
  const m = (await match({ day: 'Mon' })).matches
  assert.equal(m[0].name, 'Ada')
  assert.ok(m[0].why.includes('free on Mon'))
  assert.ok(!JSON.stringify(m).includes('example.test') && !('pay' in m[0]))
})
await test('places run out', async () => {
  fam = (await ask(ada, 'Kit')).token
  await ask(ada, 'Jo', 409)
  assert.equal((await match({})).matches.length, 1)
})
await test('the trial is half price and each day is logged once', async () => {
  tutorLink = (await agency()).tutors[0].link
  const pupil = (await agency()).pupils[0].id
  const send = (date, status) => { const body = { pupil, date, minutes: 60, note: 'n', score: 4 }; return status ? refused(status, '/api/public/tutor/' + tutorLink, 'POST', body, out) : ok('/api/public/tutor/' + tutorLink, 'POST', body, out) }
  await send('2027-03-11', 400)
  await send('2027-03-03'); await send('2027-03-03', 409); await send('2027-03-08')
  const f = await ok('/api/public/family/' + fam, 'GET', null, out)
  assert.deepEqual(f.lessons.map((l) => l.charge), [4000, 2000])
  assert.ok(!JSON.stringify(await ok('/api/public/tutor/' + tutorLink, 'GET', null, out)).includes('charge'))
})
await test('fees and tutor pay', async () => {
  const m = await ok('/api/money')
  assert.equal(m.payroll[0].due, 5000)
  await ok('/api/lessons/' + m.owing[0].id + '/paid', 'POST', {})
  await ok('/api/payroll/' + ada, 'POST', {})
  await refused(409, '/api/payroll/' + ada, 'POST', {})
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('find_tutor', { subject: 'Maths', level: 'secondary' })).content[0].text.includes('example.test')) })
await h.screens([['Tutors', 'Ada'], ['Money', 'Fees owed'], ['Settings', 'Webhooks'], ['Pupils', 'Kit']], { publicPages: ['/?find', '/?family=' + fam, '/?tutor=' + tutorLink] })
await h.done()
