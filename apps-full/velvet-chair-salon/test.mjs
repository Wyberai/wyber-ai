import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, priceFor } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, S
const out = { cookie: '' }
const slots = (service, stylist, date) => ok(`/api/public/slots?service=${S.services[service].id}&stylist=${S.stylists[stylist].id}&date=${date}`, 'GET', null, out)
const body = (service, stylist, date, t, extra) => ({ service: S.services[service].id, stylist: S.stylists[stylist].id, date, time: t, name: 'Nia', email: 'n@example.test', ...extra })
const day = async (date) => (await ok('/api/book?date=' + date)).bookings

await test('talk time is in the slot and the day off is kept', async () => {
  S = await ok('/api/public/salon', 'GET', null, out)
  assert.deepEqual([priceFor(4200, 'Senior'), priceFor(4200, 'Junior')], [5300, 3200])
  assert.equal((await slots(0, 0, '2027-03-15')).length, 0)
  token = (await ok('/api/public/bookings', 'POST', body(0, 1, '2027-03-12', '10:00'), out)).token
  const free = await slots(0, 1, '2027-03-12')
  assert.ok(free.includes('09:00') && free.includes('11:00') && !free.includes('10:45') && !free.includes('09:15'))
  await refused(409, '/api/public/bookings', 'POST', body(0, 1, '2027-03-12', '10:30'), out)
})
await test('colour needs a patch test', async () => {
  sam = await h.staff()
  await refused(409, '/api/public/bookings', 'POST', body(1, 1, '2027-03-19', '09:00'), out)
  await ok('/api/patch', 'POST', { name: 'Nia', email: 'n@example.test' }, { cookie: sam })
  await refused(409, '/api/public/bookings', 'POST', body(1, 1, '2027-03-11', '09:00'), out)
  await ok('/api/public/bookings', 'POST', body(1, 1, '2027-03-19', '09:00'), out)
})
await test('aftercare and formula follow the client', async () => {
  const b = (await day('2027-03-19'))[0]
  await refused(409, `/api/bookings/${b.id}`, 'POST', { what: 'done', care: 'c' })
  time = new Date('2027-03-19T12:00:00')
  await ok(`/api/bookings/${b.id}`, 'POST', { what: 'done', care: 'Cool rinse', formula: '6N 20 vol' }, { cookie: sam })
  const d = await ok('/api/book')
  assert.equal(d.takings, 6800)
  assert.equal(d.clients[0].formula, '6N 20 vol')
  await refused(409, `/api/bookings/${b.id}`, 'POST', { what: 'noshow' })
  assert.equal((await ok('/api/public/booking/' + token, 'GET', null, out)).price, 4200)
})
await test('cancel before the day only', async () => {
  token = (await ok('/api/public/bookings', 'POST', body(4, 1, '2027-03-26', '09:00'), out)).token
  assert.equal((await ok('/api/public/booking/' + token, 'POST', { what: 'cancel' }, out)).state, 'cancelled')
  assert.ok((await slots(4, 1, '2027-03-26')).includes('09:00'))
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('free_times', { service: 'Blow dry', date: '2027-03-26' })).content[0].text; assert.ok(t.includes('09:00') && !t.includes('@')) })
await h.screens([['Clients', 'Nia'], ['Admin', 'API keys'], ['Book', 'Nia']], { start: '/?admin', publicPages: ['/?booking=' + token] })
await h.done()
