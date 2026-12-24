import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, clashes, mins, hhmm } from './app.mjs'

let time = new Date('2027-03-01T10:00:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let cut, colour, noor, token
const DATE = '2027-03-04'
const body = (treatment, at, who = 'a', extra) => ({ treatment, date: DATE, time: at, stylist: noor, name: who, email: who + '@example.test', phone: '1', ...extra })
const book = (b, status) => (status ? refused(status, '/api/public/book', 'POST', b, out) : ok('/api/public/book', 'POST', b, out))
const day_ = (d = DATE) => ok('/api/day?date=' + d)

await test('colour needs a patch test far enough ahead', async () => {
  assert.ok(!clashes({ start: 600, first: 30, gap: 45, last: 30 }, { start: 630, first: 45, gap: 0, last: 0 }))
  assert.equal(hhmm(mins('09:45')), '09:45')
  const d = await day_()
  noor = d.stylists.find((s) => s.name === 'Noor').id
  cut = d.treatments.find((t) => t.name === 'Cut and finish').id
  colour = d.treatments.find((t) => t.name === 'Full colour').id
  await book(body(colour, '10:00'), 409)
  await ok('/api/clients', 'POST', { name: 'a', email: 'a@example.test', phone: '1', patch: true })
  await book(body(colour, '10:00'))
})
await test('someone else fits in the developing gap', async () => {
  await book(body(cut, '10:00', 'b'), 409)
  token = (await book(body(cut, '10:30', 'b'))).token
  await book(body(cut, '11:00', 'c'), 409)
  await book(body(cut, '11:45', 'c'))
})
await test('full day goes to a waitlist and is offered back', async () => {
  const t = async () => (await ok(`/api/public/times?treatment=${cut}&date=${DATE}`, 'GET', null, out)).times
  await refused(409, '/api/public/wait', 'POST', { treatment: cut, date: DATE, name: 'w', email: 'w@example.test' }, out)
  for (let left = await t(); left.length; left = await t()) await ok('/api/bookings', 'POST', { ...body(cut, left[0].time, 'f'), stylist: left[0].who[0].id })
  await ok('/api/public/wait', 'POST', { treatment: cut, date: DATE, name: 'w', email: 'w@example.test' }, out)
  await ok(`/api/public/booking/${token}/cancel`, 'POST', {}, out)
  assert.ok((await day_()).waiting[0].told)
})
await test('running late ripples only as far as it reaches', async () => {
  time = new Date('2027-03-04T09:00:00')
  const list = (await day_()).bookings.filter((b) => b.stylist === noor)
  const r = await ok(`/api/bookings/${list[0].id}/late`, 'POST', { minutes: 15 })
  assert.ok(r.told >= 1 && r.told <= list.length)
  assert.equal((await day_()).bookings.find((b) => b.id === list[0].id).delay, 15)
})
await test('no show waits 15 minutes; two of them block online booking', async () => {
  const mine = (await day_()).bookings.filter((b) => b.email === 'f@example.test').slice(0, 2)
  await refused(409, `/api/bookings/${mine[1].id}/state`, 'POST', { state: 'no show' })
  time = new Date('2027-03-04T16:45:00')
  for (const b of mine) await ok(`/api/bookings/${b.id}/state`, 'POST', { state: 'no show' })
  time = new Date('2027-03-05T09:00:00')
  await book({ ...body(cut, '10:00', 'f'), date: '2027-03-10' }, 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('day_load', { date: DATE })).content[0].text.includes('example.test')) })
await h.screens([['Clients', 'Patch test'], ['Services', 'Team'], ['Day', 'Noor']], { publicPages: ['/?book', '/?booking=' + token] })
await h.done()
