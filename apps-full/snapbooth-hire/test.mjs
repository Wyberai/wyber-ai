import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let booths, guestbook, token
const body = (extra) => ({ booth: booths[0], date: '2027-03-20', miles: 10, name: 'N', email: 'n@example.test', phone: '1', venue: 'v', extras: [], ...extra })
const enquire = (extra, status) => (status ? refused(status, '/api/public/enquire', 'POST', body(extra), out) : ok('/api/public/enquire', 'POST', body(extra), out))
const office = () => ok('/api/office')
const find = async (ref) => (await office()).bookings.find((b) => b.ref === ref)
const pay = async (ref, amount, status) => { const x = await find(ref); return status ? refused(status, `/api/bookings/${x.id}/money`, 'POST', { amount }) : ok(`/api/bookings/${x.id}/money`, 'POST', { amount }) }

await test('travel is priced; far jobs block the days either side', async () => {
  const d = await ok('/api/public/booths', 'GET', null, out)
  booths = d.booths.map((b) => b.id); guestbook = d.extras.find((e) => e.name.startsWith('Guest')).id
  await enquire({ date: '2027-03-01' }, 400)
  const r = await enquire({ miles: 120, extras: [guestbook] })
  token = r.token
  assert.equal(r.total, 36000 + 100 * 150 + 4000)
  assert.equal(r.deposit, Math.round(r.total * 0.25))
  await enquire({ date: '2027-03-19' }, 409)
  await enquire({ date: '2027-03-21' }, 409)
  await enquire({ date: '2027-03-22' })
})
await test('extras run out', async () => {
  await ok('/api/extras', 'POST', { name: 'Guest book and pens', price: 4000, stock: 1 })
  await enquire({ booth: booths[1], extras: [guestbook] }, 409)
  await enquire({ booth: booths[1] })
})
await test('a deposit books it; unpaid enquiries lapse', async () => {
  await pay('SB101', 100)
  assert.equal((await find('SB101')).state, 'enquiry')
  await pay('SB101', 999999999, 400)
  await pay('SB101', (await find('SB101')).deposit)
  assert.equal((await find('SB101')).state, 'booked')
  time = new Date('2027-03-09T10:00:00')
  assert.equal((await office()).bookings.find((b) => b.ref === 'SB102').state, 'lapsed')
})
await test('one attendant cannot be in two places; balance before done', async () => {
  const crew = (await office()).crew[0].id
  const other = await enquire({ booth: booths[2], date: '2027-03-21' })
  const a = await find('SB101'), b = await find(other.ref)
  await ok(`/api/bookings/${a.id}/attendant`, 'POST', { attendant: crew })
  await refused(409, `/api/bookings/${b.id}/attendant`, 'POST', { attendant: crew })
  assert.equal((await ok('/api/chase', 'POST', {})).sent, 1)
  await refused(409, `/api/public/booking/${token}/cancel`, 'POST', {}, out)
  time = new Date('2027-03-20T10:00:00')
  await refused(409, `/api/bookings/${a.id}/done`, 'POST', {})
  await pay('SB101', a.total - (await find('SB101')).paid)
  await ok(`/api/bookings/${a.id}/done`, 'POST', {})
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('booth_availability', { date: '2027-04-10' })).content[0].text.includes('example.test')) })
await h.screens([['Kit and crew', 'Crew'], ['Settings', 'Webhooks'], ['Jobs', 'Booked']], { publicPages: ['/?booths', '/?booking=' + token] })
await h.done()
