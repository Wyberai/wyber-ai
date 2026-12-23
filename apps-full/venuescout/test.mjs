import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let R, token, htoken
const find = (q = {}) => ok('/api/public/rooms?' + new URLSearchParams(q), 'GET', null, out)
const ask = (extra, status) => { const body = { room: R['The Snug'], date: '2027-03-13', guests: 15, layout: 'seated', occasion: 'o', name: 'N', email: 'n@example.test', ...extra }; return status ? refused(status, '/api/public/enquire', 'POST', body, out) : ok('/api/public/enquire', 'POST', body, out) }
const view = (t) => ok('/api/public/enquiry/' + t, 'GET', null, out)
const host = (body, status) => (status ? refused(status, '/api/public/host/' + htoken, 'POST', body, out) : ok('/api/public/host/' + htoken, 'POST', body, out))
const desk = () => ok('/api/desk')

await test('search by numbers, access, budget and weekend price', async () => {
  R = Object.fromEntries((await find()).rooms.map((r) => [r.name, r.id]))
  assert.deepEqual((await find({ guests: 100, layout: 'seated' })).rooms.map((r) => r.name), ['Guildhall Long Room'])
  assert.ok(!(await find({ step_free: 1 })).rooms.some((r) => r.name.startsWith('The Loft')))
  const sat = (await find({ date: '2027-03-13', budget: 12000 })).rooms
  assert.deepEqual(sat.map((r) => [r.name, r.fee]), [['The Snug', 12000]])
})
await test('one night, one hold; numbers enforced', async () => {
  await ask({ guests: 30 }, 409)
  token = (await ask({})).token
  await ask({}, 409)
  assert.ok(!(await find({ date: '2027-03-13' })).rooms.some((r) => r.name === 'The Snug'))
  htoken = (await desk()).rooms.find((r) => r.name === 'The Snug').token
})
await test('host accepts, deposit confirms, balance after', async () => {
  const e = (await ok('/api/public/host/' + htoken, 'GET', null, out)).enquiries[0]
  await refused(409, `/api/enquiries/${e.id}/deposit`, 'POST', {})
  await host({ action: 'offer', enquiry: e.id })
  await ok(`/api/enquiries/${e.id}/deposit`, 'POST', {})
  assert.equal((await view(token)).state, 'confirmed')
  await refused(409, `/api/public/enquiry/${token}/withdraw`, 'POST', {}, out)
  await ok(`/api/enquiries/${e.id}/balance`, 'POST', {})
})
await test('unanswered holds lapse and free the night', async () => {
  await host({ action: 'block', date: '2027-03-20' })
  await ask({ date: '2027-03-20' }, 409)
  const late = (await ask({ date: '2027-03-27' })).token
  time = new Date('2027-03-05T10:00:00')
  assert.equal((await view(late)).state, 'lapsed')
  await ask({ date: '2027-03-27' })
  await host({ action: 'block', date: '2027-03-27' }, 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('holds_ending', {})).content[0].text.includes('example.test')) })
await h.screens([['Rooms', 'Host page'], ['Settings', 'Webhooks'], ['Bookings', 'VS101']], { publicPages: ['/?find', '/?enquiry=' + token, '/?host=' + htoken] })
await h.done()
