import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, clock } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, V
const out = { cookie: '' }
const gaps = async (date = '2027-03-12', service = 'Standard tuning') => (await ok(`/api/public/gaps?date=${date}&service=${encodeURIComponent(service)}`, 'GET', null, out)).map((g) => g.time)
const body = (name, extra) => ({ name, kind: 'Upright', service: 'Standard tuning', date: '2027-03-12', start: 540, address: 'a', phone: '1', email: 'm@example.test', ...extra })
const see = () => ok('/api/public/piano/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/piano/' + token, 'POST', b, out)
const act = (b) => ok(`/api/visits/${V}`, 'POST', b, { cookie: sam })

await test('travel time kept between visits', async () => {
  assert.equal(clock(630), '10:30')
  token = (await ok('/api/public/visits', 'POST', body('Ann'), out)).token
  assert.equal((await gaps())[0], '11:00')
  assert.equal((await gaps('2027-03-14')).length, 0)
  await refused(409, '/api/public/visits', 'POST', body('x', { start: 600 }), out)
  await refused(409, '/api/public/visits', 'POST', body('x', { start: 660, kind: 'Digital' }), out)
  await refused(409, '/api/public/visits', 'POST', body('x', { start: 660, recital: '2027-03-11' }), out)
})
await test('finished with readings and an honest verdict', async () => {
  sam = await h.staff()
  V = (await ok('/api/round')).visits[0].id
  await refused(409, `/api/visits/${V}`, 'POST', { what: 'done' })
  time = new Date('2027-03-12T11:00:00')
  await refused(400, `/api/visits/${V}`, 'POST', { what: 'done', cents: -30, humidity: 70, report: 'r' })
  await act({ what: 'done', cents: -30, humidity: 70, report: 'Sticky keys', verdict: 'Worth repairing' })
  const v = await see()
  assert.deepEqual([v.due, v.visits[0].verdict], ['2027-09-12', 'Worth repairing'])
  await act({ what: 'paid' })
  await refused(409, `/api/visits/${V}`, 'POST', { what: 'paid' })
})
await test('due pianos are listed and reminded once', async () => {
  time = new Date('2027-09-01T09:00:00')
  const d = await ok('/api/round')
  assert.equal(d.due[0].name, 'Ann')
  await ok(`/api/pianos/${d.due[0].id}/remind`, 'POST', {}, { cookie: sam })
  await refused(409, `/api/pianos/${d.due[0].id}/remind`, 'POST', {})
})
await test('rebook from the page, cancel with a day to spare', async () => {
  await say({ what: 'book', service: 'Concert tune', date: '2027-09-10', start: 600 })
  await refused(409, '/api/public/piano/' + token, 'POST', { what: 'book', service: 'Concert tune', date: '2027-09-11', start: 600 }, out)
  const b = (await see()).visits.find((v) => v.state === 'booked')
  await say({ what: 'cancel', visit: b.id })
  await say({ what: 'every', every: 12 })
  assert.equal((await see()).due, '2028-03-12')
  token = (await ok('/api/public/visits', 'POST', body('Zed', { date: '2027-09-15', kind: 'Grand' }), out)).token
  assert.equal((await see()).visits[0].price, 9000)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('tuning_gaps', { date: '2027-09-20', service: 'Pitch raise' })).content[0].text; assert.ok(t.includes('09:00') && !t.includes('Ann')) })
await h.screens([['Pianos', 'Worth repairing'], ['Admin', 'API keys'], ['Round', 'Zed']], { start: '/?admin', publicPages: ['/?piano=' + token] })
await h.done()
