import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let P, token, sam
const out = { cookie: '' }
const body = (pet, species, extra) => ({ pet, species, name: 'Jo', email: `${pet}@example.test`, phone: '1', service: P.services[1].id, date: '2027-03-11', time: '10:00', ...extra })
const mine = () => ok('/api/public/owner/' + token, 'GET', null, out)
const act = (b) => ok('/api/public/owner/' + token, 'POST', b, out)
const desk = (d = '') => ok('/api/desk' + d)

await test('each species has its own room', async () => {
  P = await ok('/api/public/practice', 'GET', null, out)
  token = (await ok('/api/public/owners', 'POST', body('Rex', 'Dog'), out)).token
  await ok('/api/public/owners', 'POST', body('Tom', 'Cat'), out)
  await refused(409, '/api/public/owners', 'POST', body('Fido', 'Dog'), out)
  await refused(409, '/api/public/owners', 'POST', body('Rex', 'Dog', { time: '10:40' }), out)
  const d = await desk('?date=2027-03-11')
  assert.deepEqual(d.rooms.map((r) => r.list.length), [1, 1, 0])
})
await test('costs approved first', async () => {
  sam = await h.staff()
  const pet = (await mine()).pets[0].id
  await refused(400, `/api/pets/${pet}/estimate`, 'POST', { lines: 'no price' })
  await ok(`/api/pets/${pet}/estimate`, 'POST', { lines: 'Anaesthetic 80\nClean 160.50' }, { cookie: sam })
  const e = (await mine()).pets[0].estimates[0]
  assert.equal(e.total, 24050)
  assert.equal((await act({ what: 'answer', estimate: e.id, approve: true })).pets[0].estimates[0].state, 'approved')
  await refused(409, '/api/public/owner/' + token, 'POST', { what: 'answer', estimate: e.id, approve: false }, out)
})
await test('vaccination comes round again', async () => {
  const a = (await desk('?date=2027-03-11')).rooms[0].list[0]
  await refused(409, `/api/appts/${a.id}`, 'POST', { state: 'seen' })
  time = new Date('2027-03-11T12:00:00')
  await ok(`/api/appts/${a.id}`, 'POST', { state: 'seen', note: 'Calm with treats' }, { cookie: sam })
  assert.equal((await mine()).pets[0].appts[0].due, '2028-03-11')
  assert.equal((await desk()).due.length, 0)
  time = new Date('2028-02-20T09:00:00')
  assert.equal((await desk()).due[0].pet, 'Rex')
  assert.equal((await ok('/api/reminders', 'POST', {})).sent, 1)
})
await test('second pet, cancel, MCP', async () => {
  let v = await act({ what: 'pet', pet: 'Nib', species: 'Small animal' })
  v = await act({ what: 'book', pet_id: v.pets[1].id, service: P.services[0].id, date: '2028-02-21', time: '10:00' })
  v = await act({ what: 'cancel', appt: v.pets[1].appts[0].id })
  assert.equal(v.pets[1].appts[0].state, 'cancelled')
  const mcp = await h.mcp()
  assert.ok(!(await mcp('practice_day', {})).content[0].text.includes('@'))
})
await h.screens([['Patients', 'Rex'], ['Due soon', 'Rex'], ['Admin', 'API keys'], ['Rooms', 'Cat room']], { start: '/?admin', publicPages: ['/?pets=' + token] })
await h.done()
