import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, sowNow } from './app.mjs'

let time = new Date('2027-04-10T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let V, token
const seeds = (q = '') => ok('/api/public/seeds' + q, 'GET', null, out)
const order = (items, status) => { const body = { name: 'N', email: 'n@example.test', address: 'a', items }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }
const shed = async (name) => (await ok('/api/shed')).varieties.find((v) => v.name.startsWith(name))

await test('the window decides what will grow', async () => {
  assert.ok(sowNow('3,4', 4) && !sowNow('3,4', 5))
  const north = await seeds('?sun=2&depth=15')
  assert.deepEqual(north.seeds.map((s) => s.name), [])
  assert.deepEqual((await seeds('?sun=4&depth=15')).seeds.map((s) => s.name), ['Cut-and-come lettuce', 'Spring onion'])
  assert.equal((await seeds('?sun=8&depth=30')).seeds.length, 4)
  V = Object.fromEntries((await seeds()).seeds.map((s) => [s.name.split(' ')[0], s.id]))
})
await test('poor germination is not sold until it tests well', async () => {
  assert.equal((await seeds()).seeds.find((s) => s.id === V.Spring).stage, 'next season')
  await order({ [V.Spring]: 1 }, 409)
  await ok('/api/public/wait', 'POST', { variety: V.Spring, email: 'w@example.test' }, out)
  const lot = (await shed('Spring')).lots[0]
  await refused(400, `/api/lots/${lot.id}/test`, 'POST', { sown: 50, up: 60 })
  const r = await ok(`/api/lots/${lot.id}/test`, 'POST', { sown: 50, up: 40 })
  assert.deepEqual([r.germination, r.on_sale, r.told], [80, true, 1])
})
await test('oldest good lot first, stock returned on cancel', async () => {
  await ok('/api/lots', 'POST', { variety: V.Tumbling, code: 'TOMOLD', year: 2025, packets: 2 })
  const old = (await shed('Tumbling')).lots.find((l) => l.code === 'TOMOLD')
  await order({ [V.Tumbling]: 7 }, 409)
  await ok(`/api/lots/${old.id}/test`, 'POST', { sown: 20, up: 18 })
  const r = await order({ [V.Tumbling]: 7 })
  token = r.token
  assert.equal(r.total, 7 * 350)
  assert.equal((await shed('Tumbling')).lots.find((l) => l.code === 'TOMOLD').packets, 0)
  await ok(`/api/public/order/${token}/cancel`, 'POST', {}, out)
  assert.equal((await shed('Tumbling')).lots.find((l) => l.code === 'TOMOLD').packets, 2)
  time = new Date('2029-04-10T10:00:00')
  await order({ [V.Tumbling]: 7 }, 409)
  time = new Date('2027-04-10T10:00:00')
})
await test('posted orders cannot be cancelled', async () => {
  token = (await order({ [V['Cut-and-come']]: 1 })).token
  const o = (await ok('/api/shed')).orders[0]
  await ok(`/api/orders/${o.id}/post`, 'POST', {})
  await refused(409, `/api/public/order/${token}/cancel`, 'POST', {}, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('what_can_i_sow', { sun_hours: 6, pot_depth_cm: 20 })).content[0].text.includes('basil')) })
await h.screens([['Seed lots', 'Germination'], ['Settings', 'Webhooks'], ['Post', 'SP101']], { publicPages: ['/?seeds', '/?order=' + token] })
await h.done()
