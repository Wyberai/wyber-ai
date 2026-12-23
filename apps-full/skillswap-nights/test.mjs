import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let a, b, c, d, night
const circle = () => ok('/api/circle')
const view = (t) => ok('/api/public/me/' + t, 'GET', null, out)
const act = (t, body, status) => (status ? refused(status, '/api/public/me/' + t, 'POST', body, out) : ok('/api/public/me/' + t, 'POST', body, out))
const make = async (n) => (await ok('/api/public/join', 'POST', { name: n, email: n + '@example.test' }, out)).token

await test('an evening is listed only once approved', async () => {
  ;[a, b, c, d] = [await make('Ann'), await make('Bob'), await make('Cas'), await make('Dot')]
  await act(a, { action: 'propose', title: 'Knots', about: 'x', place: 'Hall', date: '2027-03-09', time: '19:00', places: 2 })
  night = (await circle()).workshops[0].id
  await act(b, { action: 'book', workshop: night }, 409)
  await ok(`/api/workshops/${night}/approve`, 'POST', {})
})
await test('places fill, then a list that moves up', async () => {
  await act(a, { action: 'book', workshop: night }, 400)
  await act(b, { action: 'book', workshop: night }); await act(c, { action: 'book', workshop: night })
  assert.equal((await act(d, { action: 'book', workshop: night })).nights[0].mine, 'waiting')
  await act(b, { action: 'leave', workshop: night })
  assert.equal((await view(d)).nights[0].mine, 'going')
})
await test('credits move only for people who came', async () => {
  await act(a, { action: 'attendance', workshop: night, present: [] }, 409)
  await act(b, { action: 'attendance', workshop: night, present: [] }, 403)
  time = new Date('2027-03-09T21:00:00')
  const came = (await circle()).workshops[0].roster.find((r) => r.name === 'Cas').id
  await act(a, { action: 'attendance', workshop: night, present: [came] })
  assert.deepEqual([(await view(a)).credits, (await view(c)).credits, (await view(d)).credits], [3, 1, 2])
})
await test('you cannot promise more credits than you have', async () => {
  for (const date of ['2027-03-20', '2027-03-21']) await act(a, { action: 'propose', title: 'T' + date, about: 'x', place: 'Hall', date, time: '19:00', places: 5 })
  const two = (await circle()).workshops.filter((w) => w.state === 'proposed')
  for (const w of two) await ok(`/api/workshops/${w.id}/approve`, 'POST', {})
  await act(c, { action: 'book', workshop: two[0].id })
  await act(c, { action: 'book', workshop: two[1].id }, 409)
  assert.ok(!JSON.stringify(await ok('/api/public/nights', 'GET', null, out)).includes('example.test'))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('upcoming_evenings', {})).content[0].text.includes('example.test')) })
await h.screens([['Members', 'Ann'], ['Settings', 'Webhooks'], ['Evenings', 'Knots']], { publicPages: ['/?nights', '/?me=' + a] })
await h.done()
