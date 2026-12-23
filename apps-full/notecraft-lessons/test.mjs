import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let S, U, T, token
const school = () => ok('/api/school')
const lesson = (extra, status) => { const body = { student: S.a, teacher: T['Ms Adler'], date: '2027-03-02', time: '16:00', minutes: 30, ...extra }; return status ? refused(status, '/api/lessons', 'POST', body) : ok('/api/lessons', 'POST', body) }
const unit = async (tag) => (await school()).units.find((u) => u.tag === tag)

await test('one of each kind per student; unit states hold', async () => {
  token = (await ok('/api/students', 'POST', { name: 'a', email: 'a@example.test', instrument: 'Violin' })).token
  await ok('/api/students', 'POST', { name: 'b', email: 'b@example.test', instrument: 'Violin' })
  const d = await school()
  S = Object.fromEntries(d.students.map((s) => [s.name, s.id])); U = Object.fromEntries(d.units.map((u) => [u.tag, u.id])); T = Object.fromEntries(d.teachers.map((t) => [t.name, t.id]))
  await ok('/api/hires', 'POST', { unit: U['VN-01'], student: S.a })
  await refused(409, '/api/hires', 'POST', { unit: U['VN-01'], student: S.b })
  await refused(409, '/api/hires', 'POST', { unit: U['VN-02'], student: S.a })
  assert.equal((await school()).students.find((s) => s.name === 'a').owed, 7800)
})
await test('teacher clashes are skipped', async () => {
  await lesson({ teacher: T['Mr Osei'] }, 409)
  await lesson({})
  await lesson({ student: S.b, time: '16:15' }, 409)
  const r = await lesson({ student: S.b, date: '2027-02-23', weeks: 1 }, 400)
  assert.ok(r !== null)
  assert.deepEqual((await lesson({ student: S.b, weeks: 3 })).skipped, ['2027-03-02'])
})
await test('monthly hire raised once', async () => {
  time = new Date('2027-04-01T10:00:00')
  assert.equal((await ok('/api/billing', 'POST', {})).made, 1)
  assert.equal((await ok('/api/billing', 'POST', {})).made, 0)
})
await test('missed lessons charged, short notice refused', async () => {
  const l = (await school()).lessons.find((x) => x.student === S.a)
  await ok(`/api/lessons/${l.id}/mark`, 'POST', { state: 'missed' })
  await lesson({ date: '2027-04-02', time: '09:00' })
  const soon = (await ok('/api/public/student/' + token, 'GET', null, out)).lessons.find((x) => x.date === '2027-04-02')
  await refused(409, `/api/public/student/${token}/cancel`, 'POST', { lesson: soon.id }, out)
})
await test('damage comes from the deposit', async () => {
  const dep = (await school()).charges.find((c) => c.label.startsWith('Deposit'))
  await ok(`/api/charges/${dep.id}/paid`, 'POST', {})
  const u = await unit('VN-01')
  await refused(400, `/api/hires/${u.hire}/return`, 'POST', { damage: 2000 })
  assert.equal((await ok(`/api/hires/${u.hire}/return`, 'POST', { damage: 2000, note: 'bridge' })).returned, 4000)
  assert.equal((await unit('VN-01')).state, 'repair')
  await ok(`/api/units/${U['VN-01']}/repaired`, 'POST', {})
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('balances', {})).content[0].text.includes('example.test')) })
await h.screens([['Accounts', 'Teachers'], ['Instruments', 'VN-01'], ['Settings', 'Webhooks'], ['Lessons', 'New student']], { publicPages: ['/?hire', '/?student=' + token] })
await h.done()
