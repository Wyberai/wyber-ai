import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build)
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const work = async (categoryId, points) => (await ok('/api/classes/k1/work', 'POST', { title: categoryId, categoryId, points, due: '2027-01-05' })).id
const set = (wid, studentId, body) => ok(`/api/work/${wid}/marks`, 'PATCH', { studentId, ...body })
const s0 = async () => (await ok('/api/classes/k1')).students.find((s) => s.id === 's0')
let hw, exam

await test('weighted grade ignores unmarked categories', async () => {
  hw = await work('c1', 10); exam = await work('c3', 100)
  await set(hw, 's0', { score: 10 }); assert.equal((await s0()).percent, 100)
  await set(exam, 's0', { score: 72 }); assert.equal((await s0()).percent, 80)
})
await test('missing counts as nothing, excused does not count', async () => {
  await set(hw, 's0', { flag: 'missing' }); assert.equal((await s0()).percent, 51.4)
  await set(hw, 's0', { flag: 'excused' }); assert.equal((await s0()).percent, 72)
  await refused(400, `/api/work/${hw}/marks`, 'PATCH', { studentId: 's0', score: 13 })
})
await test('weights must total 100', async () => {
  await refused(400, '/api/classes/k1/weights', 'PATCH', { weights: { c1: 50, c2: 50, c3: 50 } })
})
await test('families see only returned work, and no one else', async () => {
  const { token } = await s0()
  const out = { cookie: '' }
  await set(exam, 's1', { score: 1, comment: 'OTHERKID' })
  assert.equal((await ok('/api/public/report/' + token, 'GET', null, out)).classes[0].percent, null)
  await ok(`/api/work/${exam}/return`, 'POST', {})
  const r = await ok('/api/public/report/' + token, 'GET', null, out)
  assert.equal(r.classes[0].percent, 72); assert.ok(!JSON.stringify(r).includes('OTHERKID'))
  await refused(409, '/api/work/' + exam, 'DELETE')
})
await test('register cannot run ahead', async () => {
  await refused(400, '/api/classes/k1/attendance', 'POST', { date: '2999-01-01', marks: { s0: 'absent' } })
  await ok('/api/classes/k1/attendance', 'POST', { date: '2026-01-05', marks: { s0: 'absent' } })
  assert.equal((await s0()).absences, 1)
})
await test('a teacher sees only their classes', async () => {
  await refused(404, '/api/classes/k1', 'GET', null, as)
  await ok('/api/classes/k1', 'PATCH', { name: 'Year 9 Science', teacherId: (await ok('/api/me', 'GET', null, as)).user.id })
  await ok('/api/classes/k1', 'GET', null, as)
  await refused(403, '/api/classes', 'POST', { name: 'x' }, as)
})
await test('MCP', async () => { const mcp = await h.mcp(); const r = await mcp('class_grades', { classId: 'k1' }); assert.ok(!r.isError && !r.content[0].text.includes('token')) })
await h.screens([['Register', 'Save register'], ['Classes', 'weighted'], ['Settings', 'Webhooks'], ['Marks', 'Ada Brooks']], { publicPages: ['/?report=' + (await s0()).token] })
await h.done()
