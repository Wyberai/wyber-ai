import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let loft, a, b
const desk = () => ok('/api/desk')
const ask = (arrive, leave, extra = {}, status) => { const body = { room: loft, arrive, leave, guests: 2, name: 'G', email: 'g@example.test', ...extra }; return status ? refused(status, '/api/public/enquire', 'POST', body, out) : ok('/api/public/enquire', 'POST', body, out) }
const stay = (t, body, status) => (status ? refused(status, '/api/public/stay/' + t, 'POST', body, out) : ok('/api/public/stay/' + t, 'POST', body, out))
const waiting = async () => (await desk()).stays.filter((s) => s.state === 'enquired')

await test('weekend nights and cleaning are priced', async () => {
  loft = (await ok('/api/public/rooms', 'GET', null, out)).rooms.find((r) => r.name === 'Loft').id
  a = (await ask('2027-03-05', '2027-03-08')).token
  assert.equal((await ok('/api/public/stay/' + a, 'GET', null, out)).price, 11500 * 2 + 9500 + 2500)
  await ask('2027-03-08', '2027-03-08', {}, 400)
  await ask('2027-03-05', '2027-03-06', { guests: 3 }, 400)
})
await test('an offer holds the nights and the guest confirms', async () => {
  b = (await ask('2027-03-06', '2027-03-09', { email: 'h@example.test' })).token
  await stay(a, { action: 'confirm' }, 409)
  const [first, second] = await waiting()
  time = new Date('2027-03-02T12:00:00')
  assert.equal((await waiting())[0].late, true)
  await ok('/api/stays/' + first.id, 'POST', { message: 'Yes' })
  await refused(409, '/api/stays/' + second.id, 'POST', {})
  await ask('2027-03-07', '2027-03-08', {}, 409)
  assert.equal((await stay(a, { action: 'confirm' })).state, 'booked')
  assert.equal((await desk()).reply, 27)
})
await test('an unconfirmed offer lapses', async () => {
  const c = (await ask('2027-03-20', '2027-03-22')).token
  await ok('/api/stays/' + (await waiting()).find((s) => s.arrive === '2027-03-20').id, 'POST', {})
  time = new Date('2027-03-05T12:00:00')
  assert.equal((await ok('/api/public/stay/' + c, 'GET', null, out)).state, 'lapsed')
  await ask('2027-03-20', '2027-03-22')
})
await test('cleaning after the guest leaves; no private details in public', async () => {
  const id = (await desk()).stays.find((s) => s.state === 'booked').id
  await refused(409, `/api/stays/${id}/cleaned`, 'POST', {})
  time = new Date('2027-03-08T12:00:00')
  await ok(`/api/stays/${id}/cleaned`, 'POST', {})
  assert.ok(!JSON.stringify(await ok('/api/public/rooms', 'GET', null, out)).includes('example.test'))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('waiting_enquiries', {})).content[0].text.includes('example.test')) })
await h.screens([['Rooms', 'Median reply'], ['Settings', 'Webhooks'], ['Desk', 'Diary']], { publicPages: ['/?rooms', '/?stay=' + a] })
await h.done()
