import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let P, a, b, aid
const act = (t, body, status) => (status ? refused(status, '/api/public/truck/' + t, 'POST', body, out) : ok('/api/public/truck/' + t, 'POST', body, out))
const spot = (t, pitch, starts, ends, date = '2027-03-01', status) => act(t, { action: 'book', pitch, date, starts, ends }, status)
const pub = async () => (await ok('/api/public/trucks', 'GET', null, out)).trucks
const add = async (name, until = '2027-12-01') => (await ok('/api/trucks', 'POST', { name, food: 'f', email: name + '@example.test', hygiene_until: until })).token

await test('one truck a pitch, and a current hygiene certificate', async () => {
  P = (await ok('/api/market')).pitches.map((p) => p.id)
  a = await add('Alpha'); b = await add('Beta', '2027-03-05')
  await spot(a, P[0], '11:00', '15:00')
  await spot(b, P[0], '14:00', '17:00', undefined, 409)
  await spot(a, P[1], '12:00', '13:00', undefined, 409)
  await spot(b, P[0], '15:00', '17:00')
  await spot(b, P[1], '11:00', '12:00', '2027-03-08', 409)
  await spot(a, P[1], '13:00', '12:00', '2027-03-02', 400)
})
await test('parked only once checked in; followers told', async () => {
  aid = (await pub()).find((t) => t.name === 'Alpha').id
  assert.equal((await pub()).find((t) => t.id === aid).state, 'moving')
  await ok('/api/public/follow', 'POST', { truck: aid, email: 'f@example.test' }, out)
  await act(a, { action: 'late', note: 'traffic' })
  await act(a, { action: 'arrive' })
  assert.equal((await pub()).find((t) => t.id === aid).state, 'parked')
  const mail = (await ok('/api/outbox')).find((m) => m.to_ === 'f@example.test' || JSON.stringify(m).includes('f@example.test'))
  assert.ok(mail)
  const token = /unfollow=([\w-]+)/.exec(JSON.stringify(mail))[1]
  await ok('/api/public/unfollow/' + token, 'POST', {}, out)
  await refused(404, '/api/public/unfollow/' + token, 'POST', {}, out)
})
await test('sold out resets next day; gone when time is up', async () => {
  await act(a, { action: 'item', name: 'Bao', price: 500 })
  const item = (await ok('/api/public/truck/' + a, 'GET', null, out)).menu[0].id
  await act(a, { action: 'soldout', item })
  assert.equal((await pub()).find((t) => t.id === aid).menu[0].sold_out, true)
  await act(b, { action: 'soldout', item }, 404)
  time = new Date('2027-03-01T16:00:00')
  assert.equal((await pub()).find((t) => t.id === aid).state, 'closed')
  time = new Date('2027-03-02T10:00:00')
  assert.equal((await pub()).find((t) => t.id === aid).menu[0].sold_out, false)
})
await test('fees owed for days attended; suspension clears bookings', async () => {
  const m = await ok('/api/market')
  assert.deepEqual(m.owing.map((o) => [o.name, o.days]), [['Alpha', 1]])
  await ok(`/api/trucks/${m.owing[0].id}/paid`, 'POST', {})
  await spot(a, P[2], '11:00', '14:00', '2027-03-03')
  await ok(`/api/trucks/${aid}/suspend`, 'POST', { on: true })
  await spot(a, P[2], '11:00', '14:00', '2027-03-04', 409)
  assert.ok(!(await pub()).some((t) => t.id === aid))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('trucks_now', {})).content[0].text.includes('example.test')) })
await h.screens([['Trucks', 'Hygiene until'], ['Settings', 'Webhooks'], ['Pitches', 'Fees owing']], { publicPages: ['/?find', '/?truck=' + b] })
await h.done()
