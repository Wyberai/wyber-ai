import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, D, token
const out = { cookie: '' }
const body = (n, extra) => ({ day: D, name: 'W' + n, age: 30, email: `w${n}@example.test`, phone: '1', contact: 'c', medical: 'asthma' + n, ...extra })
const book = (n, extra) => ok('/api/public/walkers', 'POST', body(n, extra), out)
const no = (status, extra) => refused(status, '/api/public/walkers', 'POST', body(99, extra), out)
const see = (t = token) => ok('/api/public/walk/' + t, 'GET', null, out)
const say = (b) => ok('/api/public/walk/' + token, 'POST', b, out)
const call = (b) => ok(`/api/days/${D}`, 'POST', b, { cookie: sam })

await test('a leader takes one day, a group has a ratio', async () => {
  sam = await h.staff()
  const me = (await ok('/api/hut')).me
  await ok('/api/days', 'POST', { trip: 'Grade one scramble', date: '2027-03-20', leader: me })
  await refused(409, '/api/days', 'POST', { trip: 'Summit walk', date: '2027-03-20', leader: me })
  D = (await ok('/api/hut')).days[0].id
  await no(409, { age: 15 })
  await no(400, { age: 17 })
  await no(400, { medical: '' })
  token = (await book(1)).token
  await book(2); await book(3)
  await no(409)
})
await test('kit ticks show the leader what is missing', async () => {
  await say({ what: 'kit', have: ['Helmet', 'Walking boots', 'Jetpack'] })
  assert.equal((await see()).have.length, 2)
  const w = (await ok('/api/hut')).days[0].party[0]
  assert.ok(w.missing.includes('Head torch') && !w.missing.includes('Helmet'))
  assert.equal(w.medical, 'asthma1')
  assert.ok(!('medical' in await see()))
})
await test('the call: not too early, not up high in a gale', async () => {
  await refused(409, `/api/days/${D}`, 'POST', { what: 'call', call: 'Going', wind: 10, forecast: 'f' })
  time = new Date('2027-03-19T17:00:00')
  await refused(409, `/api/days/${D}`, 'POST', { what: 'call', call: 'Going', wind: 60, forecast: 'f' })
  await call({ what: 'call', call: 'Going, lower route', wind: 60, forecast: 'Gales on the tops' })
  assert.equal((await see()).call, 'Going, lower route')
  await refused(409, '/api/public/walk/' + token, 'POST', { what: 'cancel' }, out)
})
await test('finished with a note', async () => {
  await refused(409, `/api/days/${D}`, 'POST', { what: 'finish' })
  time = new Date('2027-03-20T17:00:00')
  await call({ what: 'finish', turned: 'Turned back at the col' })
  assert.equal((await see()).turned, 'Turned back at the col')
})
await test('cancelled for weather', async () => {
  const me = (await ok('/api/hut')).me
  await ok('/api/days', 'POST', { trip: 'Family hill day', date: '2027-04-10', leader: me })
  D = (await ok('/api/hut')).days.find((d) => d.trip === 'Family hill day').id
  token = (await book(5, { age: 9, adult: true, name: 'Zed' })).token
  time = new Date('2027-04-09T09:00:00')
  await call({ what: 'call', call: 'Cancelled for weather', wind: 70, forecast: 'Storm' })
  assert.equal((await see()).dayState, 'cancelled')
  await ok('/api/days', 'POST', { trip: 'Night navigation', date: '2027-04-20', leader: me })
  D = (await ok('/api/hut')).days.find((d) => d.trip === 'Night navigation').id
  await book(6, { name: 'Yan' })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('guided_days', {})).content[0].text; assert.ok(t.includes('Night navigation') && !t.includes('Yan')) })
await h.screens([['Day log', 'Turned back at the col'], ['Admin', 'API keys'], ['Days', 'Night navigation']], { start: '/?admin', publicPages: ['/?walk=' + token] })
await h.done()
