import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let small, a, b
const farm = () => ok('/api/farm')
const boxes = () => ok('/api/public/boxes', 'GET', null, out)
const join = async (name, dislikes = '') => ok('/api/public/join', 'POST', { size: small, drop_point: 'Library', name, email: name + '@example.test', dislikes }, out)
const me = (t, body, status) => (status ? refused(status, '/api/public/me/' + t, 'POST', body, out) : ok('/api/public/me/' + t, 'POST', body, out))

await test('the cut-off moves to next week after Tuesday', async () => {
  assert.equal((await boxes()).week, '2027-03-05')
  time = new Date('2027-03-03T10:00:00')
  assert.equal((await boxes()).week, '2027-03-12')
  time = new Date('2027-03-01T10:00:00')
})
await test('places are limited and the list moves up', async () => {
  await ok('/api/sizes', 'POST', { name: 'Small', price: 1200, items: 3, places: 2 })
  small = (await boxes()).sizes.find((s) => s.name === 'Small').id
  a = (await join('ann', 'kale')).token
  await join('bo')
  const w = await join('cy')
  assert.equal(w.state, 'waiting')
  b = w.token
})
await test('boxes avoid dislikes and report shortages', async () => {
  await refused(409, '/api/pack', 'POST', { week: '2027-03-05' })
  for (const [crop, portions] of [['Kale', 9], ['Leeks', 2], ['Chard', 2], ['Squash', 1]]) await ok('/api/harvest', 'POST', { week: '2027-03-05', crop, grower: 'g', portions })
  assert.deepEqual(await ok('/api/pack', 'POST', { week: '2027-03-05' }), { made: 2, short: 0 })
  const f = await farm()
  assert.ok(!f.boxes.find((x) => x.name === 'ann').contents.includes('Kale'))
  assert.ok(f.harvest.every((x) => x.packed <= x.portions))
  await me(a, { action: 'skip' }, 409)
  assert.equal((await ok('/api/pack', 'POST', { week: '2027-03-05' })).made, 0)
})
await test('skipping and leaving', async () => {
  time = new Date('2027-03-03T10:00:00')
  await me(a, { action: 'skip' })
  await me(a, { action: 'leave' })
  assert.equal((await ok('/api/public/me/' + b, 'GET', null, out)).state, 'active')
  await me(a, { action: 'skip' }, 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('packing_needs', {})).content[0].text.includes('example.test')) })
time = new Date('2027-03-01T10:00:00')
await h.screens([['Households', 'cy'], ['Settings', 'Webhooks'], ['This week', 'Harvest']], { publicPages: ['/?boxes', '/?me=' + b] })
await h.done()
