import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let clock = new Date('2027-03-01T08:50:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
const me = (await ok('/api/me')).user.id
const base = { patient: 'Ann', dob: '1980-01-01', providerId: me, typeId: 't2', date: '2027-03-01', time: '09:00' }
const move = (aid, action, extra) => ok(`/api/appts/${aid}/move`, 'POST', { action, ...extra })
const no = (aid, body) => refused(409, `/api/appts/${aid}/move`, 'POST', body)
let a, b

await test('lengths, hours and double booking', async () => {
  a = (await ok('/api/appts', 'POST', base)).id
  await refused(409, '/api/appts', 'POST', { ...base, patient: 'Bo', time: '09:20' })
  await refused(400, '/api/appts', 'POST', { ...base, patient: 'Bo', time: '17:40' })
  b = (await ok('/api/appts', 'POST', { ...base, patient: 'Bo', time: '09:40', typeId: 't1' })).id
})
await test('one patient per room', async () => {
  await no(a, { action: 'room', roomId: 'r1' })
  await move(a, 'arrive'); await move(b, 'arrive')
  clock = new Date('2027-03-01T09:10:00')
  await move(a, 'room', { roomId: 'r1' })
  await no(b, { action: 'room', roomId: 'r1' })
  assert.equal((await ok('/api/day')).appts[1].waiting, 20)
})
await test('the wall screen names nobody', async () => {
  const d = await ok('/api/public/display', 'GET', null, { cookie: '' })
  assert.equal(d.called[0].room, 'Room 1'); assert.equal(d.waiting.length, 1)
  assert.ok(!/Ann|Bo\b|1980/.test(JSON.stringify(d)))
})
await test('no-shows only after the time has passed', async () => {
  const c = (await ok('/api/appts', 'POST', { ...base, patient: 'Cy', time: '11:00' })).id
  await no(c, { action: 'noshow' })
  clock = new Date('2027-03-01T11:30:00')
  await move(c, 'noshow'); await move(a, 'done')
  const s = await ok('/api/stats')
  assert.equal(s.noShow, 50); assert.equal(s.wait, 20)
})
await test('staff see no numbers', async () => { const as = { cookie: await h.staff() }; await refused(403, '/api/stats', 'GET', null, as); await ok('/api/day', 'GET', null, as) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('clinic_day', {})).content[0].text.includes('1980')) })
await h.screens([['Numbers', 'Average wait'], ['Settings', 'Appointment types'], ['The day', 'Phlebotomy']], { publicPages: ['/?display'] })
await h.done()
