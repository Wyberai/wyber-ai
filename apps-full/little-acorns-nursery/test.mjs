import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, months, monthly } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let T, sam
const out = { cookie: '' }
const reg = async (name, born, days, mail = `${name}@example.test`) => (await ok('/api/public/children', 'POST', { name, parent: 'P', email: mail, born, start: '2027-04-01', days }, out)).token
const nursery = () => ok('/api/nursery')
const child = async (name) => (await nursery()).children.find((c) => c.name === name)
const act = async (name, body) => ok(`/api/children/${(await child(name)).id}`, 'POST', body)

await test('ages and fees', async () => {
  assert.deepEqual([months('2025-03-11', '2027-03-10'), months('2025-03-10', '2027-03-10'), monthly(6400, 2, false), monthly(6400, 2, true)], [23, 24, 54400, 48960])
  await refused(400, '/api/public/children', 'POST', { name: 'x', parent: 'p', email: 'x@example.test', born: '2020-01-01', start: '2027-04-01', days: ['Mon'] }, out)
  await refused(400, '/api/public/children', 'POST', { name: 'x', parent: 'p', email: 'x@example.test', born: '2025-01-01', start: '2027-04-01', days: [] }, out)
})
await test('a full day blocks the offer', async () => {
  T = await reg('Ivy', '2025-01-01', ['Mon', 'Tue'])
  await reg('Bo', '2025-01-01', ['Tue'])
  const room = (await nursery()).rooms.find((r) => r.name === 'Saplings')
  await ok(`/api/rooms/${room.id}`, 'POST', { places: 1, per_day: 6400 })
  sam = await h.staff()
  await ok(`/api/children/${(await child('Ivy')).id}`, 'POST', { what: 'offer' }, { cookie: sam })
  assert.equal((await child('Bo')).fits, false)
  await refused(409, `/api/children/${(await child('Bo')).id}`, 'POST', { what: 'offer' })
  await refused(409, `/api/rooms/${room.id}`, 'POST', { places: 0, per_day: 1 })
})
await test('accept, notes home, sibling', async () => {
  await refused(409, `/api/children/${(await child('Ivy')).id}`, 'POST', { what: 'note', note: 'x' })
  let v = await ok('/api/public/child/' + T, 'POST', { accept: true }, out)
  assert.deepEqual([v.state, v.monthly], ['enrolled', 54400])
  await act('Ivy', { what: 'note', ate: 'Soup', note: 'Muddy' })
  await act('Ivy', { what: 'note', ate: 'Soup', note: 'Muddier' })
  v = await ok('/api/public/child/' + T, 'GET', null, out)
  assert.deepEqual([v.diary.length, v.diary[0].note], [1, 'Muddier'])
  const s = await reg('Jo', '2023-08-01', ['Fri'], 'Ivy@example.test')
  assert.equal((await ok('/api/public/child/' + s, 'GET', null, out)).monthly, monthly(5600, 1, true))
})
await test('leaving frees the place', async () => {
  await act('Ivy', { what: 'leave' })
  assert.equal((await child('Bo')).fits, true)
  await act('Bo', { what: 'offer' })
  const mcp = await h.mcp()
  const t = (await mcp('nursery_places', {})).content[0].text
  assert.ok(t.includes('Saplings') && !t.includes('Bo'))
})
await h.screens([['Waiting', 'Jo'], ['Admin', 'API keys'], ['Rooms', 'Oaks preschool']], { start: '/?admin', publicPages: ['/?child=' + T] })
await h.done()
