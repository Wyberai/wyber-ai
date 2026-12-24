import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, visit
const out = { cookie: '' }
const sign = async (name, type, extra) => (await ok('/api/public/people', 'POST', { name, type, age: 70, visit, guests: 1, phone: '1', email: 'r@example.test', ...extra }, out)).token
const warden = () => ok('/api/warden')
const pid = async (name) => (await warden()).people.find((p) => p.name === name).id
const act = async (name, b) => ok(`/api/people/${await pid(name)}`, 'POST', b, { cookie: sam })
const stop = async (name, b) => refused(409, `/api/people/${await pid(name)}`, 'POST', b)
const see = () => ok('/api/public/person/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/person/' + token, 'POST', b, out)

await test('over sixty, and six to lunch', async () => {
  visit = (await ok('/api/public/court', 'GET', null, out)).visits[0]
  await refused(400, '/api/public/people', 'POST', { name: 'y', type: 'One bed', age: 40, visit, phone: '1', email: 'y@example.test' }, out)
  token = await sign('Ada', 'Bungalow', { guests: 3 })
  await sign('Bea', 'Bungalow', { guests: 3 })
  await refused(409, '/api/public/people', 'POST', { name: 'c', type: 'One bed', age: 70, visit, phone: '1', email: 'c@example.test' }, out)
})
await test('the longest waiting gets the offer', async () => {
  sam = await h.staff()
  await act('Ada', { what: 'wait' })
  await act('Bea', { what: 'wait' })
  await stop('Bea', { what: 'offer', home: 'B1' })
  await act('Ada', { what: 'offer', home: 'B1' })
  await stop('Bea', { what: 'offer', home: 'B1' })
  assert.equal((await see()).monthly, 162000)
})
await test('accept, extras, move in', async () => {
  await stop('Ada', { what: 'move' })
  await say({ what: 'accept' })
  assert.equal((await say({ what: 'extras', extras: ['Parking bay'] })).monthly, 165500)
  await refused(400, '/api/public/person/' + token, 'POST', { what: 'extras', extras: ['Yacht'] }, out)
  await act('Ada', { what: 'move' })
})
await test('lunch closes at ten, and the well check', async () => {
  await ok('/api/menu', 'POST', { date: '2027-03-10', main: 'Fish pie', other: 'Soup' }, { cookie: sam })
  await ok('/api/menu', 'POST', { date: '2027-03-11', main: 'Stew', other: 'Salad' }, { cookie: sam })
  await say({ what: 'lunch', date: '2027-03-10', choice: 'Soup' })
  await refused(400, '/api/public/person/' + token, 'POST', { what: 'lunch', date: '2027-03-11', choice: 'Cake' }, out)
  time = new Date('2027-03-10T10:05:00')
  await refused(409, '/api/public/person/' + token, 'POST', { what: 'lunch', date: '2027-03-10', choice: '' }, out)
  assert.equal((await warden()).lunch[0].choice, 'Soup')
  assert.equal((await warden()).people.find((p) => p.name === 'Ada').well, null)
  assert.equal((await say({ what: 'well' })).well, true)
  assert.equal((await warden()).people.find((p) => p.name === 'Ada').well, 'self')
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('homes_free', {})).content[0].text; assert.ok(t.includes('Two bed') && !t.includes('Ada')) })
await h.screens([['People', 'Bea'], ['Admin', 'API keys'], ['Today', 'Ada']], { start: '/?admin', publicPages: ['/?home=' + token] })
await h.done()
