import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, price } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, room
const out = { cookie: '' }
const slots = (players = 4, date = '2027-03-20') => ok(`/api/public/slots?date=${date}&players=${players}`, 'GET', null, out)
const body = (team, t, extra) => ({ date: '2027-03-20', players: 4, room, time: t, team, name: 'n', phone: '1', email: 'j@example.test', ...extra })
const book = async (team, t, extra) => (await ok('/api/public/games', 'POST', body(team, t, extra), out)).token
const desk = () => ok('/api/desk')
const gid = async (team) => (await desk()).games.find((g) => g.team === team).id
const act = async (team, b) => ok(`/api/games/${await gid(team)}`, 'POST', b, { cookie: sam })
const see = (t = token) => ok('/api/public/game/' + t, 'GET', null, out)

await test('rooms by team size, each slot once', async () => {
  assert.deepEqual([price(2), price(4), price(6)], [5800, 9600, 13400])
  assert.equal((await slots(2)).length, 3)
  room = (await slots()).find((r) => r.name === 'Night Ferry').id
  token = await book('Alpha', '11:00')
  await refused(409, '/api/public/games', 'POST', body('x', '11:00'), out)
  await book('Beta', '13:00')
  await book('Gamma', '15:00', { board: false })
  assert.deepEqual((await slots()).find((r) => r.id === room).times, ['17:00', '19:00'])
})
await test('timed games, nudges cost two minutes', async () => {
  sam = await h.staff()
  const a = await gid('Alpha')
  await refused(409, `/api/games/${a}`, 'POST', { what: 'start' })
  time = new Date('2027-03-20T11:00:00')
  await act('Alpha', { what: 'start' })
  await refused(409, `/api/games/${await gid('Beta')}`, 'POST', { what: 'start' })
  await act('Alpha', { what: 'nudge' })
  time = new Date('2027-03-20T11:40:00')
  assert.equal((await see()).left, 1080)
  await act('Alpha', { what: 'finish', escaped: true })
  const v = await see()
  assert.deepEqual([v.seconds, v.escaped], [2520, true])
})
await test('over the hour is not an escape, and private teams stay off', async () => {
  await act('Beta', { what: 'start' })
  time = new Date('2027-03-20T12:50:00')
  await act('Beta', { what: 'finish', escaped: true })
  await act('Gamma', { what: 'start' })
  time = new Date('2027-03-20T13:00:00')
  await act('Gamma', { what: 'finish', escaped: true })
  assert.deepEqual((await see()).board.map((b) => b.team), ['Alpha'])
  await refused(409, `/api/public/game/${token}/cancel`, 'POST', {}, out)
  token = await book('Zed', '11:00', { date: '2027-04-10' })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('free_slots', { date: '2027-05-01' })).content[0].text; assert.ok(t.includes('19:00') && !t.includes('@')) })
await h.screens([['Rooms', 'Radio Silence'], ['Admin', 'API keys'], ['Games', 'Zed']], { start: '/?admin', publicPages: ['/?game=' + token] })
await h.done()
