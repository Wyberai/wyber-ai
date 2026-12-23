import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, moon } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let N, token
const post = (path, body, status) => (status ? refused(status, path, 'POST', body, out) : ok(path, 'POST', body, out))
const book = (email, people, scopes = 0, status) => post('/api/public/book', { night: N, name: 'N', email, people, scopes }, status)
const field = () => ok('/api/field')
const view = () => ok('/api/public/booking/' + token, 'GET', null, out)

await test('moon phase is right for known dates', async () => {
  assert.equal(moon('2024-04-08').name, 'New moon')
  assert.equal(moon('2024-04-23').name, 'Full moon')
})
await test('places and telescopes are limited', async () => {
  await ok('/api/nights', 'POST', { date: '2027-03-10', backup: '2027-03-12', time: '20:00', target: 'Saturn', places: 6, scopes: 2, price: 800, scope_fee: 500 })
  N = (await ok('/api/public/nights', 'GET', null, out)).nights[0].id
  const r = await book('a@example.test', 3, 2)
  token = r.token
  assert.equal(r.total, 3400)
  await book('a@example.test', 1, 0, 409)
  await book('b@example.test', 2, 1, 409)
  await book('b@example.test', 4, 0, 409)
  await book('b@example.test', 3)
})
await test('cloud moves the night and everyone with it', async () => {
  await ok(`/api/nights/${N}/call`, 'POST', { call: 'move', note: 'cloud' })
  assert.deepEqual([(await view()).date, (await view()).state], ['2027-03-12', 'booked'])
  await refused(409, `/api/nights/${N}/call`, 'POST', { call: 'move' })
  await ok(`/api/nights/${N}/call`, 'POST', { call: 'go' })
  assert.equal((await view()).call, 'go')
})
await test('arrivals, sightings and calling off', async () => {
  const x = (await field()).nights[0].bookings[0]
  await refused(409, `/api/bookings/${x.id}/arrived`, 'POST', {})
  await refused(409, `/api/nights/${N}/sighting`, 'POST', { object: 'Saturn' })
  time = new Date('2027-03-12T20:30:00')
  await ok(`/api/bookings/${x.id}/arrived`, 'POST', {})
  await ok(`/api/nights/${N}/sighting`, 'POST', { object: 'Saturn' })
  await ok(`/api/nights/${N}/call`, 'POST', { call: 'off', note: 'fog' })
  assert.equal((await view()).state, 'refund due')
  await ok(`/api/bookings/${x.id}/refunded`, 'POST', {})
})
await test('MCP', async () => { await ok('/api/nights', 'POST', { date: '2027-04-10', backup: '2027-04-11', time: '21:00', target: 'Jupiter', places: 20, scopes: 4, price: 800, scope_fee: 500 }); const mcp = await h.mcp(); assert.ok((await mcp('nights', {})).content[0].text.includes('Jupiter')) })
await h.screens([['Plan', 'If cloudy'], ['Settings', 'Webhooks'], ['Nights', 'Jupiter']], { publicPages: ['/?nights', '/?booking=' + token] })
await h.done()
