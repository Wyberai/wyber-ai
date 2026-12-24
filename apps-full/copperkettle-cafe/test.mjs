import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T08:10:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let token, sam
const out = { cookie: '' }
const times = async (date, party, window = 0) => (await ok(`/api/public/times?date=${date}&party=${party}&window=${window}`, 'GET', null, out)).times
const book = (party, at, extra = {}) => ok('/api/public/bookings', 'POST', { date: '2027-03-11', time: at, party, name: 'Iris', email: 'i@example.test', ...extra }, out)
const floor = (d = '') => ok('/api/floor' + d)

await test('smallest table first, window on request, Mondays shut', async () => {
  assert.deepEqual(await times('2027-03-15', 2), [])
  assert.ok(!(await times('2027-03-10', 2)).includes('08:30') && (await times('2027-03-10', 2)).includes('09:00'))
  await book(2, '09:00')
  token = (await book(2, '09:00', { window: true })).token
  const b = (await floor('?date=2027-03-11')).bookings
  assert.deepEqual(b.map((x) => x.table_).sort(), [1, 2])
  await book(8, '09:00')
  assert.ok(!(await times('2027-03-11', 7)).includes('09:30') && (await times('2027-03-11', 7)).includes('10:30'))
})
await test('seat, walk in, cancel', async () => {
  sam = await h.staff()
  await ok('/api/walkins', 'POST', { table: 6, party: 3 }, { cookie: sam })
  await refused(409, '/api/walkins', 'POST', { table: 6, party: 1 })
  await refused(400, '/api/walkins', 'POST', { table: 2, party: 5 })
  assert.equal((await floor()).tables[5].here.party, 3)
  const x = (await floor()).bookings[0]
  await ok(`/api/bookings/${x.id}`, 'POST', { what: 'leave' }, { cookie: sam })
  await refused(409, `/api/bookings/${x.id}`, 'POST', { what: 'seat' })
  assert.equal((await ok(`/api/public/booking/${token}/cancel`, 'POST', {}, out)).state, 'cancelled')
})
await test('the bread runs out', async () => {
  await ok('/api/bread', 'POST', { loaves: 1 }, { cookie: sam })
  const dish = async (n) => (await floor()).menu.find((d) => d.name === n)
  const full = await dish('Full breakfast')
  await ok('/api/orders', 'POST', { dish: full.id, qty: 6 }, { cookie: sam })
  await refused(409, '/api/orders', 'POST', { dish: full.id, qty: 2 })
  await ok('/api/orders', 'POST', { dish: full.id })
  assert.deepEqual([(await dish('Full breakfast')).available, (await dish('Porridge with plums')).available], [false, true])
  const v = await ok('/api/public/cafe', 'GET', null, out)
  assert.equal(v.bread, 0)
  const soup = await dish('Pot of tea')
  await ok(`/api/dishes/${soup.id}`, 'POST', {})
  assert.equal((await dish('Pot of tea')).available, false)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('cafe_today', {})).content[0].text.includes('Full breakfast')) })
const t = (await book(2, '11:00')).token
await h.screens([['Bookings', 'Bookings'], ['Kitchen', 'Loaves baked'], ['Admin', 'API keys'], ['Floor', 'Table 9']], { start: '/?admin', publicPages: ['/?table=' + t] })
await h.done()
