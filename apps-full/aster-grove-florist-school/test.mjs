import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, C, W, token, first, ninth
const out = { cookie: '' }
const take = (cls, n) => ok('/api/public/places', 'POST', { class: cls, name: 'P' + n, email: `p${n}@example.test`, phone: '1' }, out)
const see = (t) => ok('/api/public/place/' + t, 'GET', null, out)
const studio = () => ok('/api/studio')
const act = (p, what) => ok(`/api/places/${p}`, 'POST', { what }, { cookie: sam })

await test('classes do not clash', async () => {
  sam = await h.staff()
  await ok('/api/classes', 'POST', { course: 'Wreath making', date: '2027-04-07', time: '18:00' }, { cookie: sam })
  await ok('/api/classes', 'POST', { course: 'Six week basics', date: '2027-03-20', time: '10:00' }, { cookie: sam })
  await refused(409, '/api/classes', 'POST', { course: 'Bridal day', date: '2027-03-20', time: '10:00' })
  const s = await studio();[C, W] = [s.classes[0].id, s.classes[1].id]
})
await test('eight places then a list that moves up', async () => {
  first = (await take(C, 1)).token
  for (let i = 2; i <= 8; i++) await take(C, i)
  const n = await take(C, 9); ninth = n.token
  assert.equal(n.state, 'waiting')
  await refused(409, '/api/public/places', 'POST', { class: C, name: 'x', email: 'p9@example.test', phone: '1' }, out)
  assert.equal((await see(ninth)).waiting, 1)
  await ok(`/api/public/place/${first}/cancel`, 'POST', {}, out)
  assert.equal((await see(ninth)).state, 'booked')
})
await test('no cancelling in the last week', async () => {
  time = new Date('2027-03-16T09:00:00')
  await refused(409, `/api/public/place/${ninth}/cancel`, 'POST', {}, out)
})
await test('flower order from who is coming', async () => {
  assert.equal((await studio()).order[0].stems, 160)
})
await test('certificate after five of six weeks, one mark a week', async () => {
  const p = (await studio()).classes.find((c) => c.id === C).people.find((x) => x.name === 'P9').id
  await refused(409, `/api/places/${p}`, 'POST', { what: 'attended' })
  for (let week = 0; week < 5; week++) {
    time = new Date(Date.parse('2027-03-20T12:00:00') + week * 7 * 86400000)
    await act(p, 'attended')
    await refused(409, `/api/places/${p}`, 'POST', { what: 'attended' })
  }
  await act(p, 'paid')
  const v = await see(ninth)
  assert.deepEqual([v.certificate, v.until], [true, '2027-04-24'])
})
await test('cancelling a class tells everyone', async () => {
  time = new Date('2027-04-01T09:00:00')
  token = (await take(W, 20)).token
  await ok(`/api/classes/${W}/cancel`, 'POST', {}, { cookie: sam })
  assert.equal((await see(token)).state, 'cancelled')
  await ok('/api/classes', 'POST', { course: 'Dried flowers', date: '2027-05-05', time: '18:00' }, { cookie: sam })
  const d = (await studio()).classes.find((c) => c.course === 'Dried flowers').id
  token = (await take(d, 30)).token
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('open_classes', {})).content[0].text; assert.ok(t.includes('Dried flowers') && !t.includes('P30')) })
await h.screens([['Flower order', 'Six week basics'], ['Admin', 'API keys'], ['Classes', 'Dried flowers']], { start: '/?admin', publicPages: ['/?place=' + token] })
await h.done()
