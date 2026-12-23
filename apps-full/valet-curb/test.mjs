import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, hhmm } from './app.mjs'

let time = new Date('2027-03-01T07:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let wash, deep, token
const slots = (q) => ok('/api/public/slots?' + new URLSearchParams({ package: wash, size: 'small', postcode: 'N7 1AA', date: '2027-03-02', ...q }), 'GET', null, out)
const book = (extra, status) => { const body = { package: wash, size: 'small', postcode: 'N7 1AA', date: '2027-03-02', start: 480, reg: 'ab1', address: 'a', name: 'N', email: 'n@example.test', phone: '1', ...extra }; return status ? refused(status, '/api/public/book', 'POST', body, out) : ok('/api/public/book', 'POST', body, out) }
const view = () => ok('/api/public/job/' + token, 'GET', null, out)
const act = (body, status) => (status ? refused(status, '/api/public/job/' + token, 'POST', body, out) : ok('/api/public/job/' + token, 'POST', body, out))

await test('size scales price and time; travel kept between jobs', async () => {
  assert.equal(hhmm(605), '10:05')
  const d = await ok('/api/public/packages', 'GET', null, out)
  wash = d.packages[0].id; deep = d.packages[1].id
  const big = await slots({ size: 'large' })
  assert.deepEqual([big.price, big.minutes], [3750, 70])
  token = (await book({})).token
  const times = (await slots({})).slots.map((s) => s.time)
  assert.ok(!times.includes('08:30') && !times.includes('09:00') && times.includes('09:30'))
  await book({ start: 510 }, 409)
  await book({ postcode: 'SW1' }, 409)
  await book({ postcode: 'N1 9ZZ' })
  await book({ postcode: 'N1 9ZZ' }, 409)
})
await test('rain stands down outside washes only, and they rebook', async () => {
  const inside = await book({ package: deep, start: 720 })
  assert.equal((await ok('/api/raincheck', 'POST', { date: '2027-03-02' })).moved, 2)
  assert.equal((await ok('/api/public/job/' + inside.token, 'GET', null, out)).state, 'booked')
  assert.equal((await view()).state, 'rain check')
  await act({ action: 'move', date: '2027-03-03', start: 600 })
  assert.deepEqual([(await view()).date, (await view()).time, (await view()).price], ['2027-03-03', '10:00', 2500])
})
await test('on the day: damage noted, done, paid; no late changes', async () => {
  time = new Date('2027-03-03T09:00:00')
  await act({ action: 'cancel' }, 409)
  const j = (await ok('/api/rounds')).jobs[0]
  await refused(409, `/api/jobs/${j.id}/paid`, 'POST', {})
  await ok(`/api/jobs/${j.id}/next`, 'POST', { damage: 'scratch on door' })
  await ok(`/api/jobs/${j.id}/next`, 'POST', {})
  await ok(`/api/jobs/${j.id}/paid`, 'POST', {})
  assert.equal((await view()).damage, 'scratch on door')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('round', { date: '2027-03-03' })).content[0].text.includes('example.test')) })
await h.screens([['Vans and prices', 'Postcodes'], ['Settings', 'Webhooks'], ['Rounds', 'Van one']], { publicPages: ['/?book', '/?job=' + token] })
await h.done()
