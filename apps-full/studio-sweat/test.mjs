import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T06:00:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let a, b, c, cls
const studio = () => ok('/api/studio')
const me = (who) => ok('/api/public/me/' + who.token, 'GET', null, out)
const act = (who, body, status) => (status ? refused(status, '/api/public/me/' + who.token, 'POST', body, out) : ok('/api/public/me/' + who.token, 'POST', body, out))
const join = (name) => ok('/api/public/join', 'POST', { name, email: name + '@example.test' }, out)

await test('the week comes from the timetable and mats fill', async () => {
  ;[a, b, c] = [await join('a'), await join('b'), await join('c')]
  await ok('/api/slots', 'POST', { weekday: 2, time: '09:00', name: 'Tiny', teacher: 'T', mats: 1 })
  cls = (await studio()).classes.find((x) => x.name === 'Tiny').id
  assert.equal((await act(a, { class: cls })).waiting, false)
  assert.equal((await act(b, { class: cls })).waiting, true)
  await act(a, { class: cls }, 409)
  assert.equal((await me(b)).credits, 1)
})
await test('an early cancel refunds and moves the waitlist up', async () => {
  const mat = (await me(a)).mats[0].id
  assert.equal((await act(a, { action: 'cancel', mat })).refunded, true)
  assert.equal((await me(a)).credits, 1)
  assert.equal((await me(b)).mats[0].state, 'booked')
  assert.equal((await me(b)).credits, 0)
  await act(b, { class: (await studio()).classes[0].id }, 409)
})
await test('a late cancel keeps the credit', async () => {
  time = new Date('2027-03-02T05:00:00')
  const mat = (await me(b)).mats[0].id
  assert.equal((await act(b, { action: 'cancel', mat })).refunded, false)
  assert.equal((await me(b)).credits, 0)
})
await test('register on the day, and calling a class off returns credits', async () => {
  await act(c, { class: cls })
  const reg = (await ok('/api/classes/' + cls)).register.find((r) => r.state === 'booked')
  await ok('/api/mats/' + reg.id, 'POST', { came: true })
  const later = (await studio()).classes.find((x) => x.date === '2027-03-03').id
  await act(a, { class: later })
  await ok(`/api/classes/${later}/off`, 'POST', {})
  assert.equal((await me(a)).credits, 1)
})
await test('packs add classes with a new expiry', async () => {
  const m = (await studio()).members.find((x) => x.name === 'b')
  await ok(`/api/members/${m.id}/pack`, 'POST', { credits: 10 })
  assert.equal((await me(b)).credits, 10)
  assert.equal((await me(b)).expires, '2027-05-31')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('running_low', {})).content[0].text.includes(a.token)) })
await h.screens([['Members', 'Classes left'], ['Timetable', 'Sunrise flow'], ['Settings', 'Webhooks'], ['This week', 'Sunrise flow']], { publicPages: ['/?timetable', '/?me=' + a.token] })
await h.done()
