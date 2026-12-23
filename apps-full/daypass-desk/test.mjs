import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let D, a, b
const desks = (d = '2027-03-01') => ok('/api/public/desks?date=' + d, 'GET', null, out)
const join = async (n) => (await ok('/api/public/join', 'POST', { name: n, email: n + '@example.test' }, out)).token
const mine = (t) => ok('/api/public/me/' + t, 'GET', null, out)
const act = (t, body, status) => (status ? refused(status, '/api/public/me/' + t, 'POST', body, out) : ok('/api/public/me/' + t, 'POST', body, out))
const book = (t, desk, extra = {}, status) => act(t, { action: 'book', desk, date: '2027-03-01', ...extra }, status)

await test('one desk each, one person a desk, closed days', async () => {
  D = (await desks()).desks.map((d) => d.id)
  a = await join('a'); b = await join('b')
  await book(a, D[0])
  await book(a, D[1], {}, 409)
  await book(b, D[0], {}, 409)
  await act(b, { action: 'book', desk: D[0], date: '2027-03-06' }, 409)
  assert.equal((await desks('2027-03-06')).desks.length, 0)
})
await test('bundle days spent and returned', async () => {
  await ok('/api/bundles', 'POST', { email: 'b@example.test' })
  await book(b, D[1], { useBundle: true })
  assert.equal((await mine(b)).days, 9)
  await act(b, { action: 'release', pass: (await mine(b)).passes[0].id })
  assert.equal((await mine(b)).days, 10)
  await book(b, D[1], { useBundle: true })
})
await test('unpaid no-shows are released after the hold time', async () => {
  time = new Date('2027-03-01T11:30:00')
  assert.ok((await desks()).desks.some((d) => d.id === D[0]))
  assert.equal((await mine(a)).passes[0].state, 'released')
  assert.equal((await mine(b)).passes.find((p) => p.state === 'held').bundle, 1)
  await book(a, D[2])
  const p = (await ok('/api/floor')).desks.find((d) => d.pass?.name === 'b').pass
  await ok(`/api/passes/${p.id}/arrive`, 'POST', {})
  await refused(409, `/api/passes/${p.id}/paid`, 'POST', {})
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('free_desks', { date: '2027-03-02' })).content[0].text.includes('Quiet room')) })
await h.screens([['Desks', 'Members'], ['Settings', 'Webhooks'], ['Floor', 'Taken']], { publicPages: ['/?desks', '/?me=' + a] })
await h.done()
