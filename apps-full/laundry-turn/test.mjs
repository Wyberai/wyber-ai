import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:30:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let M, A, B, token, other
const out = { cookie: '' }
const day = (date = '2027-03-10') => ok('/api/days/' + date)
const book = (flat, date, start, machine = M) => ok('/api/slots', 'POST', { flat, machine, date, start })

await test('machines, flats and slots', async () => {
  await ok('/api/machines', 'POST', { name: 'Washer' })
  await ok('/api/flats', 'POST', { name: '2A', email: 'a@example.test' })
  await ok('/api/flats', 'POST', { name: '3B' })
  const d = await day()
  M = d.grid[0].id; A = d.flats[0].id; B = d.flats[1].id; token = d.flats[0].token; other = d.flats[1].token
  await book(A, '2027-03-10', 9)
  await refused(409, '/api/slots', 'POST', { flat: B, machine: M, date: '2027-03-10', start: 9 })
  await refused(400, '/api/slots', 'POST', { flat: B, machine: M, date: '2027-03-10', start: 10 })
  await refused(400, '/api/slots', 'POST', { flat: B, machine: M, date: '2027-03-10', start: 7 })
  await refused(400, '/api/slots', 'POST', { flat: B, machine: M, date: '2027-03-30', start: 7 })
})
await test('a weekly limit per flat', async () => {
  for (const start of [11, 13, 15]) await book(A, '2027-03-10', start)
  await refused(409, '/api/slots', 'POST', { flat: A, machine: M, date: '2027-03-14', start: 9 })
  await book(A, '2027-03-15', 9)
})
await test('a flat starts and cancels only its own', async () => {
  const d = await ok('/api/public/flat/' + token, 'GET', null, out)
  const mine = d.grid[0].slots.filter((s) => s.mine)
  assert.equal(mine.length, 4)
  await refused(403, '/api/public/flat/' + other, 'POST', { what: 'cancel', slot: mine[1].id }, out)
  await refused(409, '/api/public/flat/' + token, 'POST', { what: 'start', slot: mine[1].id }, out)
  await ok('/api/public/flat/' + token, 'POST', { what: 'start', slot: mine[0].id }, out)
  await ok('/api/public/flat/' + token, 'POST', { what: 'cancel', slot: mine[3].id }, out)
  time = new Date('2027-03-10T13:30:00')
  const g = (await day()).grid[0].slots
  assert.deepEqual([g.find((s) => s.start === 9).state, g.find((s) => s.start === 11).state, g.find((s) => s.start === 13).state], ['used', 'missed', 'booked'])
  const theirs = (await ok('/api/public/flat/' + other, 'GET', null, out)).grid[0].slots
  assert.equal(theirs.some((s) => s.id), false)
})
await test('a fault clears the bookings ahead', async () => {
  await ok('/api/public/flat/' + other, 'POST', { what: 'fault', machine: M, fault: 'Will not drain' }, out)
  assert.equal((await day('2027-03-15')).grid[0].slots.every((s) => s.state === 'free'), true)
  await refused(409, '/api/slots', 'POST', { flat: B, machine: M, date: '2027-03-12', start: 9 })
  const mcp = await h.mcp()
  assert.ok((await mcp('faults', {})).content[0].text.includes('drain'))
  await ok(`/api/machines/${M}/fixed`, 'POST', {})
  await book(B, '2027-03-12', 9)
})
await h.screens([['Block', 'Add machine'], ['Me⚙', 'home screen'], ['Slots', 'Washer']], { publicPages: ['/?flat=' + token] })
await h.done()
