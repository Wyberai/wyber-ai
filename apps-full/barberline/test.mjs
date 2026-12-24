import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-02T12:00:00') // a Tuesday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let theo, cut, beard, token
const times = async (date, service = cut) => (await ok(`/api/public/times?barber=${theo}&service=${service}&date=${date}`, 'GET', null, out)).map((t) => t.time)
const book = (date, start, service = cut, status, who = 'a') => { const body = { barber: theo, service, date, start, name: who, email: who + '@example.test' }; return status ? refused(status, '/api/public/book', 'POST', body, out) : ok('/api/public/book', 'POST', body, out) }

await test('free times respect hours, the clock and days off', async () => {
  const m = await ok('/api/public/menu', 'GET', null, out)
  theo = m.barbers.find((b) => b.name === 'Theo').id; cut = m.services.find((s) => s.name === 'Cut').id; beard = m.services.find((s) => s.name === 'Cut and beard').id
  assert.equal((await times('2027-03-02'))[0], '12:15')
  assert.equal((await times('2027-03-03')).at(-1), '17:30')
  assert.deepEqual(await times('2027-03-08'), []) // Monday off
  assert.deepEqual(await times('2027-04-30'), [])
})
await test('a chair cannot be double booked', async () => {
  token = (await book('2027-03-03', 600, beard)).token
  await book('2027-03-03', 615, cut, 409, 'b')
  await book('2027-03-03', 570, beard, 409, 'b')
  await book('2027-03-03', 570, cut, 0, 'b')
  assert.ok(!(await times('2027-03-03')).includes('10:30'))
})
await test('the customer moves their visit; the waitlist hears of a cancel', async () => {
  const send = (body) => ok('/api/public/visit/' + token, 'POST', body, out)
  assert.equal((await send({ date: '2027-03-03', start: 615 })).time, '10:15')
  await ok('/api/public/wait', 'POST', { date: '2027-03-03', name: 'W', email: 'w@example.test' }, out)
  await send({ action: 'cancel' })
  assert.ok((await ok('/api/outbox')).some((x) => x.recipient === 'w@example.test'))
  await refused(409, '/api/public/visit/' + token, 'POST', { action: 'cancel' }, out)
})
await test('finish only visits that are due; takings follow', async () => {
  const v = (await ok('/api/diary?date=2027-03-03')).visits[0]
  await refused(409, '/api/visits/' + v.id, 'POST', { state: 'done' })
  time = new Date('2027-03-03T18:00:00')
  await ok('/api/visits/' + v.id, 'POST', { state: 'done' })
  await refused(409, '/api/visits/' + v.id, 'POST', { state: 'done' })
  assert.equal((await ok('/api/takings'))[0].total, 2600)
})
await test('the desk can write in a walk-in once per chair', async () => {
  const body = { name: 'Walk', time: '09:00', barber: theo, service: cut }
  await ok('/api/walkins', 'POST', body)
  await refused(409, '/api/walkins', 'POST', body)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('diary', { date: '2027-03-03' })).content[0].text.includes('example.test')) })
await h.screens([['Takings', 'Theo'], ['Team', 'Weekdays'], ['Settings', 'Webhooks'], ['Chairs', 'Malik']], { publicPages: ['/?book', '/?visit=' + token] })
await h.done()
