import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let nibble, token
const club = () => ok('/api/club')
const join = (pet, avoid, status) => { const body = { plan: nibble, pet, animal: 'dog', size: 'small', avoid, owner: 'O', email: pet + '@example.test', address: 'a' }; return status ? refused(status, '/api/public/join', 'POST', body, out) : ok('/api/public/join', 'POST', body, out) }
const me = (body, status) => (status ? refused(status, '/api/public/me/' + token, 'POST', body, out) : ok('/api/public/me/' + token, 'POST', body, out))

await test('boxes avoid what the pet cannot have', async () => {
  nibble = (await ok('/api/public/plans', 'GET', null, out)).plans.find((p) => p.name === 'Nibble').id
  token = (await join('rex', 'Chicken, fish')).token
  assert.deepEqual(await ok('/api/run', 'POST', {}), { made: 1, short: 0 })
  const box = (await club()).boxes[0]
  assert.equal(box.items.length, 3)
  assert.ok(!box.items.some((i) => ['Chicken twists', 'Salmon bites', 'Tug ring'].includes(i)))
  assert.equal((await ok('/api/run', 'POST', {})).made, 0)
})
await test('sent only when paid', async () => {
  const b = (await club()).boxes[0]
  await refused(409, `/api/boxes/${b.id}/sent`, 'POST', {})
  await me({ action: 'loved', box: b.id, item: b.items[0] }, 409)
  await ok(`/api/boxes/${b.id}/paid`, 'POST', {})
  await ok(`/api/boxes/${b.id}/sent`, 'POST', {})
  assert.equal((await me({ action: 'loved', box: b.id, item: b.items[0] })).boxes[0].loved, b.items[0])
})
await test('a short box is held until it is filled', async () => {
  await me({ action: 'update', avoid: 'chicken, fish, wheat, peanut, lamb, sweet', address: 'b' })
  await ok('/api/items', 'POST', { name: 'Sweet potato chews', type: 'treat', animal: 'dog', size: 'any', contains: 'sweet potato' })
  time = new Date('2027-04-01T09:00:00')
  assert.equal((await ok('/api/run', 'POST', {})).short, 1)
  const b = (await club()).boxes[0]
  await ok(`/api/boxes/${b.id}/paid`, 'POST', {})
  await refused(409, `/api/boxes/${b.id}/sent`, 'POST', {})
  await refused(409, `/api/boxes/${b.id}/fill`, 'POST', {})
  await ok('/api/items', 'POST', { name: 'Carrot sticks', type: 'treat', animal: 'dog', size: 'any', contains: '', stock: 5 })
  await ok('/api/items', 'POST', { name: 'Apple rings', type: 'treat', animal: 'dog', size: 'any', contains: '', stock: 5 })
  await ok(`/api/boxes/${b.id}/fill`, 'POST', {})
  await ok(`/api/boxes/${b.id}/sent`, 'POST', {})
})
await test('paused pets get no box; a full or paused plan takes no more', async () => {
  await me({ action: 'pause' })
  time = new Date('2027-05-01T09:00:00')
  assert.equal((await ok('/api/run', 'POST', {})).made, 0)
  await ok('/api/plans', 'POST', { name: 'Nibble', about: 'x', price: 1800, treats: 2, toys: 1, cap: 1, state: 'open' })
  await join('max', '', 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('packing_list', {})).content[0].text.includes(token)) })
await h.screens([['Stock', 'Carrot sticks'], ['Plans', 'rex'], ['Settings', 'Webhooks'], ['Packing', 'Boxes for']], { publicPages: ['/?plans', '/?me=' + token] })
await h.done()
