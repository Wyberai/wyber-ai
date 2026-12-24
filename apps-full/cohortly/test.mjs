import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let clock = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let cid, code, token
const learn = () => ok('/api/public/learn/' + token, 'GET', null, out)
const hand = (l, work) => ok(`/api/public/learn/${token}/${l}`, 'POST', { work }, out)

await test('joining respects seats and keeps the link private', async () => {
  cid = (await ok('/api/cohorts', 'POST', { courseId: 'c1', name: 'One', start: '2027-03-01', seats: 1 })).id
  code = (await ok('/api/cohorts/' + cid)).code
  assert.deepEqual(await ok('/api/public/join/' + code, 'POST', { name: 'Ann', email: 'ann@example.test' }, out), { ok: true })
  await refused(409, '/api/public/join/' + code, 'POST', { name: 'Bo', email: 'bo@example.test' }, out)
  token = (await ok('/api/cohorts/' + cid)).roster[0].token
})
await test('lessons unlock by day and locked ones say nothing', async () => {
  const c = await learn()
  assert.deepEqual(c.lessons.map((l) => l.open), [true, false, false])
  assert.equal(c.lessons[1].body, undefined)
  await refused(409, `/api/public/learn/${token}/l2`, 'POST', { work: 'x' }, out)
  clock = new Date('2027-03-09T10:00:00')
  assert.equal((await ok('/api/cohorts/' + cid)).roster[0].behind, 3)
})
await test('review loop', async () => {
  await hand('l1', 'first try')
  const who = (await ok('/api/review'))[0]
  await refused(400, '/api/review', 'POST', { studentId: who.studentId, lessonId: 'l1', passed: false })
  await ok('/api/review', 'POST', { studentId: who.studentId, lessonId: 'l1', passed: false, feedback: 'More detail' })
  assert.equal((await learn()).lessons[0].state, 'again')
  await hand('l1', 'second try')
  await ok('/api/review', 'POST', { studentId: who.studentId, lessonId: 'l1', passed: true })
  await refused(409, `/api/public/learn/${token}/l1`, 'POST', { work: 'x' }, out)
})
await test('finishing earns a checkable certificate', async () => {
  await hand('l2', 'done')
  const who = (await ok('/api/review'))[0]
  await ok('/api/review', 'POST', { studentId: who.studentId, lessonId: 'l2', passed: true })
  assert.equal((await learn()).certificate, null)
  const c = await hand('l3', '')
  assert.ok(c.certificate)
  assert.equal((await ok('/api/public/certificate/' + c.certificate, 'GET', null, out)).name, 'Ann')
  await refused(404, '/api/public/certificate/nope', 'GET', null, out)
})
await test('staff review but cannot change courses', async () => { const as = { cookie: await h.staff() }; await ok('/api/review', 'GET', null, as); await refused(403, '/api/courses', 'POST', { title: 'x' }, as) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('cohorts', {})).content[0].text.includes(code)) })
clock = new Date()
await h.screens([['Review', 'Nothing waiting'], ['Courses', 'Lead with the answer'], ['Settings', 'Webhooks'], ['Cohorts', 'One']], { publicPages: ['/?join=' + code, '/?learn=' + token] })
await h.done()
