import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let a, b, desk, kitchen, late, token
const slots = () => ok('/api/slots')
const book = (s, v) => ok(`/api/slots/${s}/book`, 'POST', { volunteerId: v })
const no = (status, s, v) => refused(status, `/api/slots/${s}/book`, 'POST', { volunteerId: v })

await test('shifts repeat weekly', async () => {
  const base = { event: 'E', date: '2027-03-02', needed: 1 }
  await ok('/api/slots', 'POST', { ...base, role: 'Desk', start: '10:00', end: '13:00', weeks: 3 })
  await ok('/api/slots', 'POST', { ...base, role: 'Kitchen', start: '12:00', end: '14:00', skill: 'Food' })
  await ok('/api/slots', 'POST', { ...base, role: 'Late', start: '13:00', end: '15:00' })
  const s = await slots()
  assert.equal(s.length, 5)
  ;[desk, kitchen, late] = ['Desk', 'Kitchen', 'Late'].map((r) => s.find((x) => x.role === r).id)
  await refused(400, '/api/slots', 'POST', { ...base, role: 'x', start: '13:00', end: '12:00' })
})
await test('skills, capacity and clashes', async () => {
  a = (await ok('/api/volunteers', 'POST', { name: 'A One', email: 'a@example.test', skills: 'food' })).id
  b = (await ok('/api/volunteers', 'POST', { name: 'B Two', email: 'b@example.test' })).id
  await book(desk, a)
  await no(409, desk, b)
  await no(409, kitchen, b)
  await no(409, kitchen, a)
  await book(late, a)
})
await test('the public join form never reveals a link', async () => {
  const r = await ok('/api/public/join', 'POST', { name: 'Intruder', email: 'a@example.test' }, out)
  assert.deepEqual(r, { ok: true })
  assert.equal((await ok('/api/volunteers')).length, 2)
  token = (await ok('/api/volunteers')).find((v) => v.id === b).token
})
await test('a volunteer books and cancels for themselves', async () => {
  const me = await ok('/api/public/me/' + token, 'GET', null, out)
  assert.ok(!JSON.stringify(me).includes('A One'))
  await ok('/api/public/me/' + token, 'POST', { slot: late === desk ? desk : (await slots()).filter((x) => x.role === 'Desk')[1].id }, out)
  await ok('/api/public/me/' + token, 'POST', { slot: (await slots()).filter((x) => x.role === 'Desk')[1].id, cancel: true }, out)
  await refused(404, '/api/public/me/' + token, 'POST', { slot: desk, cancel: true }, out)
})
await test('reminders once, then attendance and hours', async () => {
  assert.equal((await ok('/api/remind', 'POST', {})).sent, 2)
  assert.equal((await ok('/api/remind', 'POST', {})).sent, 0)
  await refused(409, `/api/slots/${desk}/mark`, 'POST', { volunteerId: a, state: 'attended' })
  time = new Date('2027-03-02T18:00:00')
  await ok(`/api/slots/${desk}/mark`, 'POST', { volunteerId: a, state: 'attended' })
  await ok(`/api/slots/${late}/mark`, 'POST', { volunteerId: a, state: 'missed' })
  const v = (await ok('/api/volunteers')).find((x) => x.id === a)
  assert.equal(v.hours, 3); assert.equal(v.missed, 1)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('volunteers', {})).content[0].text; assert.ok(!t.includes('@') && !t.includes(token)) })
await h.screens([['Volunteers', 'Their page'], ['Settings', 'Webhooks'], ['Rota', 'Desk']], { publicPages: ['/?join', '/?me=' + token] })
await h.done()
