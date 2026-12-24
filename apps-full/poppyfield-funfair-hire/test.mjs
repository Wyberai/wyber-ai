import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, B
const out = { cookie: '' }
const body = (items, extra) => ({ name: 'Lou', group: 'Elm School', items, date: '2027-06-12', hours: 4, ground: 'Grass', postcode: 'AB1', phone: '1', email: 'p@example.test', ...extra })
const book = (items, extra) => ok('/api/public/bookings', 'POST', body(items, extra), out)
const no = (status, items, extra) => refused(status, '/api/public/bookings', 'POST', body(items, extra), out)
const act = (b) => ok(`/api/bookings/${B}`, 'POST', b, { cookie: sam })
const see = () => ok('/api/public/fete/' + token, 'GET', null, out)

await test('stock by date and extra hours charged', async () => {
  await no(400, {})
  const r = await book({ 'Swing boats': 1, 'Hook a duck': 1 }, { hours: 6 })
  token = r.token
  assert.equal(r.total, 42000 + 8000 + 2 * 2500 * 3)
  await no(409, { 'Swing boats': 1 })
  const c = await ok('/api/public/check?date=2027-06-12', 'GET', null, out)
  assert.deepEqual([c.crewFree, c.items.find((i) => i.name === 'Swing boats').left], [3, 0])
})
await test('crew limit and indoor rules', async () => {
  await no(409, { 'Helter skelter': 1, 'Coconut shy': 2 })
  await no(409, { 'Helter skelter': 1 }, { ground: 'Indoor hall' })
  await book({ 'Helter skelter': 1 }, { date: '2027-06-19' })
})
await test('the organiser sees pitch and power', async () => {
  const v = await see()
  assert.deepEqual([v.pitch.square, v.pitch.sockets, v.pitch.staff, v.state], [69, 0, 3, 'held'])
})
await test('deposit, weather call, release frees stock', async () => {
  sam = await h.staff()
  B = (await ok('/api/yard')).bookings[0].id
  await refused(400, `/api/bookings/${B}`, 'POST', { what: 'payment', amount: 100 })
  await act({ what: 'payment', amount: 20000 })
  await refused(409, `/api/bookings/${B}`, 'POST', { what: 'weather', note: 'n' })
  time = new Date('2027-06-10T09:00:00')
  await act({ what: 'weather', note: 'Dry. We are coming.' })
  assert.equal((await see()).note, 'Dry. We are coming.')
  await act({ what: 'release' })
  await book({ 'Swing boats': 1 })
  token = (await book({ 'Tombola stall': 1 }, { group: 'Zed Cubs', date: '2027-07-01' })).token
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('free_on_date', { date: '2027-08-01' })).content[0].text; assert.ok(t.includes('Coconut shy') && !t.includes('Elm')) })
await h.screens([['Stock', 'Candyfloss'], ['Admin', 'API keys'], ['Fetes', 'Zed Cubs']], { start: '/?admin', publicPages: ['/?fete=' + token] })
await h.done()
