import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, rate } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T06:00:00') })
const { test, ok, refused } = h
await h.owner()
let S, sam
const surf = (q = '', cookie) => ok('/api/surf' + q, 'GET', null, cookie ? { cookie } : {})
const spot = { min_cm: 80, max_cm: 200, min_period: 10, offshore: 'N', tide: 'mid' }
const good = { cm: 120, period: 12, wind: 'NW', knots: 10, tide: 'mid' }

await test('the rating follows what the spot likes', async () => {
  assert.deepEqual(rate(spot, good), { stars: 5, why: [] })
  assert.deepEqual(rate(spot, { ...good, wind: 'S', tide: 'high' }), { stars: 3, why: ['wrong wind', 'wrong tide'] })
  assert.deepEqual(rate(spot, { ...good, cm: 40 }), { stars: 2, why: ['too small'] })
  assert.equal(rate(spot, { ...good, wind: 'S', knots: 4 }).stars, 5)
})
await test('readings by day', async () => {
  await refused(400, '/api/spots', 'POST', { name: 'x', min_cm: 100, max_cm: 90, offshore: 'N' })
  await ok('/api/spots', 'POST', { name: 'Point', ...spot })
  S = (await surf()).spots[0].id
  await refused(400, `/api/spots/${S}/check`, 'POST', { ...good, date: '2027-03-20' })
  await ok(`/api/spots/${S}/check`, 'POST', good)
  await ok(`/api/spots/${S}/check`, 'POST', { ...good, cm: 300, call: 'Huge' })
  assert.equal((await surf()).spots[0].check.stars, 2)
  assert.equal((await surf('?date=2027-03-11')).spots[0].check, null)
})
await test('crew, sessions and privacy', async () => {
  sam = await h.staff()
  await ok(`/api/spots/${S}/going`, 'POST', {}, { cookie: sam })
  await ok(`/api/spots/${S}/going`, 'POST', {})
  assert.deepEqual([(await surf()).spots[0].crew.length, (await surf()).spots[0].stage], [2, 'going'])
  await ok(`/api/spots/${S}/going`, 'POST', {})
  await ok(`/api/spots/${S}/surfed`, 'POST', { minutes: 60, stars: 4 }, { cookie: sam })
  assert.deepEqual([(await surf()).sessions.length, (await surf('', sam)).sessions.length, (await surf('', sam)).spots[0].stage], [0, 1, 'surfed'])
  await refused(403, '/api/spots/' + S, 'DELETE', null, { cookie: sam })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('dawn_call', {})).content[0].text.includes('Huge')) })
await h.screens([['Log', 'Log a session'], ['Spots', 'Add a spot'], ['Me⚙', 'home screen'], ['Call', 'Point']])
await h.done()
