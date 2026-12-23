import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-02T10:00:00') // a Tuesday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let fox, owl, a, b, c
const circuit = () => ok('/api/circuit')
const make = async (team) => (await ok('/api/public/register', 'POST', { team, email: team + '@example.test' }, out)).token
const act = (t, body, status) => (status ? refused(status, '/api/public/team/' + t, 'POST', body, out) : ok('/api/public/team/' + t, 'POST', body, out))
const book = (t, venue, date = '2027-03-02', status) => act(t, { action: 'book', venue, date, people: 4 }, status)

await test('nights fall on the venue weekday', async () => {
  for (const [name, tables] of [['Fox', 2], ['Owl', 5]]) await ok('/api/venues', 'POST', { name, area: 'a', weekday: 2, time: '20:00', tables, fee: 200, theme: 't' })
  ;[fox, owl] = (await circuit()).venues.map((v) => v.id)
  ;[a, b, c] = [await make('Alpha'), await make('Bravo'), await make('Charlie')]
  await refused(409, '/api/public/register', 'POST', { team: 'alpha', email: 'x@example.test' }, out)
  await book(a, fox, '2027-03-03', 400)
})
await test('a full quiz has a waiting list that moves up', async () => {
  await book(a, fox); await book(b, fox)
  assert.equal((await book(c, fox)).mine[0].state, 'waiting')
  await book(c, owl, '2027-03-02', 409)
  const mine = (await ok('/api/public/team/' + a, 'GET', null, out)).mine[0]
  await act(a, { action: 'cancel', booking: mine.id })
  assert.equal((await ok('/api/public/team/' + c, 'GET', null, out)).mine[0].state, 'in')
})
await test('scores feed the league', async () => {
  const sheet = (await circuit()).nights.find((n) => n.venue === fox).sheet
  const scores = Object.fromEntries(sheet.map((s) => [s.id, s.name === 'Charlie' ? 50 : 40]))
  await ok(`/api/venues/${fox}/scores`, 'POST', { date: '2027-03-02', scores })
  const l = (await circuit()).league
  assert.deepEqual(l.map((x) => [x.team, x.points]), [['Charlie', 10], ['Bravo', 8]])
  await refused(409, `/api/venues/${fox}/scores`, 'POST', { date: '2027-03-09', scores })
})
await test('a cancelled night tells the teams', async () => {
  await book(a, owl, '2027-03-09')
  await ok(`/api/venues/${owl}/cancel`, 'POST', { date: '2027-03-09' })
  await book(b, owl, '2027-03-09', 409)
  assert.ok((await ok('/api/outbox')).some((m) => m.subject.startsWith('No quiz at Owl')))
  assert.ok(!JSON.stringify(await ok('/api/public/nights', 'GET', null, out)).includes('example.test'))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('next_quizzes', {})).content[0].text.includes(a)) })
await h.screens([['League', 'Venues'], ['Settings', 'Webhooks'], ['Nights', 'Public page']], { publicPages: ['/?nights', '/?team=' + a] })
await h.done()
