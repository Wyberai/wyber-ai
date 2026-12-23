import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let screen, sid, first, code
const house = () => ok('/api/house')
const add = (timeOfDay, date = '2027-03-01', status) => { const body = { film: 'F' + timeOfDay, minutes: 100, rating: 'PG', screen, date, time: timeOfDay, price: 900 }; return status ? refused(status, '/api/shows', 'POST', body) : ok('/api/shows', 'POST', body) }
const book = (seats, status) => { const body = { show: sid, seats, name: 'N', email: 'n@example.test' }; return status ? refused(status, '/api/public/book', 'POST', body, out) : ok('/api/public/book', 'POST', body, out) }

await test('screenings in one room cannot overlap', async () => {
  screen = (await house()).screens.find((s) => s.name === 'Attic').id
  await add('18:00')
  await add('19:00', '2027-03-01', 409)
  await add('16:30', '2027-03-01', 409)
  await add('16:00')
  sid = (await house()).shows.find((s) => s.time === '18:00').id
})
await test('a seat is sold once', async () => {
  first = await book(['A1', 'A2'])
  await book(['A2'], 409); await book(['Z1'], 400); await book([], 400)
  assert.deepEqual((await ok('/api/public/shows/' + sid, 'GET', null, out)).taken.sort(), ['A1', 'A2'])
})
await test('cancelling frees the seats', async () => {
  const t = await book(['B1'])
  await ok(`/api/public/ticket/${t.token}/cancel`, 'POST', {}, out)
  await book(['B1'])
})
await test('the door admits each ticket once, for the right film', async () => {
  code = first.code
  const other = (await house()).shows.find((s) => s.time === '16:00').id
  await refused(409, `/api/shows/${other}/admit`, 'POST', { code })
  assert.equal((await ok(`/api/shows/${sid}/admit`, 'POST', { code: code.toLowerCase() })).due, 1800)
  await refused(409, `/api/shows/${sid}/admit`, 'POST', { code })
})
await test('a cancelled screening releases everyone', async () => {
  assert.equal((await ok(`/api/shows/${sid}/cancel`, 'POST', {})).told, 1)
  await book(['C1'], 409)
  assert.ok((await ok('/api/outbox')).some((m) => m.subject.startsWith('Cancelled')))
})
await test('started films are not sold', async () => {
  time = new Date('2027-03-01T16:30:00')
  sid = (await house()).shows.find((s) => s.time === '16:00').id
  await book(['A1'], 409)
  time = new Date('2027-03-01T10:00:00')
  await book(['A1'])
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('screenings', {})).content[0].text.includes(first.token)) })
await h.screens([['Box office', 'Screens'], ['Settings', 'Webhooks'], ['Programme', 'F16:00']], { publicPages: ['/?films', '/?ticket=' + first.token] })
await h.done()
