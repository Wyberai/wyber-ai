import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, me, t2
const round = (cookie) => ok('/api/round', 'GET', null, cookie ? { cookie } : {})
const act = (s, name, body = {}, cookie, status) => (status ? refused(status, `/api/stops/${s.id}/${name}`, 'POST', body, cookie ? { cookie } : {}) : ok(`/api/stops/${s.id}/${name}`, 'POST', body, cookie ? { cookie } : {}))

await test('the office builds rounds', async () => {
  sam = await h.staff()
  me = (await round()).drivers.find((p) => p.name === 'Sam Staff').id
  await ok('/api/stops', 'POST', { name: 'A', address: '1 Road', driver: me, email: 'a@example.test' })
  t2 = (await ok('/api/stops', 'POST', { name: 'B', address: '2 Road', driver: me })).token
  await ok('/api/stops', 'POST', { name: 'C', address: '3 Road' })
  await refused(400, '/api/stops', 'POST', { name: 'D', address: '4', date: '2027-03-01' })
  await refused(403, '/api/stops', 'POST', { name: 'D', address: '4' }, { cookie: sam })
})
await test('a driver sees only their round and can reorder it', async () => {
  const d = await round(sam)
  assert.deepEqual(d.stops.map((s) => s.name), ['A', 'B'])
  await act(d.stops[1], 'up', {}, sam)
  assert.deepEqual((await round(sam)).stops.map((s) => s.name), ['B', 'A'])
  const c = (await round()).stops.find((s) => s.name === 'C')
  await act(c, 'delivered', { received_by: 'x' }, sam, 403)
})
await test('tracking shows stops before yours', async () => {
  const a = (await round()).stops.find((s) => s.name === 'A')
  const track = async () => (await ok('/api/public/track/' + a.track.split('=')[1], 'GET', null, { cookie: '' }))
  assert.equal((await track()).stopsBefore, 1)
  assert.equal((await ok('/api/public/track/' + t2, 'GET', null, { cookie: '' })).stopsBefore, 0)
})
await test('deliver, miss, retry', async () => {
  const [b, a] = (await round(sam)).stops
  await act(b, 'go', {}, sam)
  await act(b, 'delivered', {}, sam, 400)
  await act(b, 'delivered', { received_by: 'Jo' }, sam)
  await act(b, 'delivered', { received_by: 'Jo' }, sam, 409)
  await act(a, 'failed', { reason: 'bored' }, sam, 400)
  await act(a, 'failed', { reason: 'nobody in' }, sam)
  assert.equal((await ok(`/api/stops/${a.id}/retry`, 'POST', {})).date, '2027-03-11')
  assert.equal((await round()).stops.length, 2)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('todays_round', {})).content[0].text.includes('delivered')) })
await h.screens([['Missed', 'Nothing missed'], ['Add', 'New stop'], ['Me', 'home screen'], ['Round', '3 Road']], { publicPages: ['/?track=' + t2] })
await h.done()
