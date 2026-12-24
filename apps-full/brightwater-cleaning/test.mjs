import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let F, token, C, sam
const out = { cookie: '' }
const ask = async (address, service = 0) => (await ok('/api/public/homes', 'POST', { service: F.services[service].id, rooms: 2, baths: 1, weekday: 1, name: 'n', email: 'n@example.test', address }, out)).token
const rota = () => ok('/api/rota')
const hid = async (a) => (await rota()).homes.find((x) => x.address === a).id
const mine = () => ok('/api/public/home/' + token, 'GET', null, out)

await test('price from rooms', async () => {
  F = await ok('/api/public/firm', 'GET', null, out)
  const q = await ok(`/api/public/price?service=${F.services[0].id}&rooms=2&baths=1`, 'GET', null, out)
  assert.deepEqual(q, { price: 5500, hours: 3 })
  token = await ask('One')
})
await test('a cleaner day fills up', async () => {
  await ok('/api/cleaners', 'POST', { name: 'Dee', days: '1,2', hours: 5 })
  C = (await rota()).cleaners[0].id
  sam = await h.staff()
  await refused(403, `/api/homes/${await hid('One')}/assign`, 'POST', { cleaner: C, start: '2027-03-15' }, { cookie: sam })
  await refused(409, `/api/homes/${await hid('One')}/assign`, 'POST', { cleaner: C, start: '2027-03-17' })
  await ok(`/api/homes/${await hid('One')}/assign`, 'POST', { cleaner: C, start: '2027-03-15' })
  await ask('Two')
  await refused(409, `/api/homes/${await hid('Two')}/assign`, 'POST', { cleaner: C, start: '2027-03-15' })
  assert.equal((await mine()).visits.length, 6)
})
await test('skip with notice; checklist at the door', async () => {
  let v = await mine()
  await ok('/api/public/home/' + token, 'POST', { visit: v.visits[1].id }, out)
  time = new Date('2027-03-14T09:00:00')
  await refused(409, '/api/public/home/' + token, 'POST', { visit: v.visits[0].id }, out)
  await refused(409, `/api/visits/${v.visits[0].id}`, 'POST', { done: ['Floors'] })
  time = new Date('2027-03-15T12:00:00')
  await refused(400, `/api/visits/${v.visits[0].id}`, 'POST', { done: ['nonsense'] })
  await ok(`/api/visits/${v.visits[0].id}`, 'POST', { done: ['Floors', 'Bathroom'] }, { cookie: sam })
  assert.ok((await ok('/api/outbox')).some((m) => m.subject === 'Something was missed'))
  assert.equal((await rota()).unpaid.length, 1)
  await ok(`/api/visits/${v.visits[0].id}`, 'POST', { paid: true })
  v = await mine()
  assert.deepEqual([v.visits[0].state, v.visits[1].state, v.cleaner], ['done', 'skipped', 'Dee'])
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('cleaning_week', {})).content[0].text; assert.ok(t.includes('Two') && !t.includes('@')) })
await h.screens([['Homes', 'Two'], ['Team', 'Add cleaner'], ['Admin', 'API keys'], ['This week', 'This week']], { start: '/?admin', publicPages: ['/?home=' + token] })
await h.done()
