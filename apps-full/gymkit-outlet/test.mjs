import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let bar, token
const floor = () => ok('/api/floor')
const one = async () => (await floor()).items.find((x) => x.id === bar)
const stock = () => ok('/api/public/stock', 'GET', null, out)
const hold = (who, status) => { const body = { item: bar, name: who, email: who + '@example.test' }; return status ? refused(status, '/api/public/reserve', 'POST', body, out) : ok('/api/public/reserve', 'POST', body, out) }

await test('nothing is listed until every check passes', async () => {
  await ok('/api/items', 'POST', { name: 'Bar', category: 'weights', kg: 20, cost: 4000, source: 'S' })
  bar = (await floor()).items[0].id
  assert.equal((await stock()).items.length, 0)
  const checks = (await floor()).checks.weights
  const r = await ok(`/api/items/${bar}/test`, 'POST', { passed: checks.slice(1), grade: 'A', price: 9000 })
  assert.equal(r.state, 'repair')
  await refused(400, `/api/items/${bar}/test`, 'POST', { passed: checks, price: 9000 })
  await ok(`/api/items/${bar}/test`, 'POST', { passed: checks, grade: 'B', price: 9000 })
  const pub = JSON.stringify(await stock())
  assert.ok(pub.includes('GK5001') && !pub.includes('cost') && !pub.includes('source'))
})
await test('one holder at a time; holds lapse', async () => {
  await hold('a'); await hold('b', 409)
  time = new Date('2027-03-05T09:00:00')
  await hold('b')
})
await test('a sale carries a warranty', async () => {
  token = (await ok(`/api/items/${bar}/sell`, 'POST', {})).token
  await refused(409, `/api/items/${bar}/sell`, 'POST', {})
  const w = await ok('/api/public/warranty/' + token, 'GET', null, out)
  assert.equal(w.until, '2027-06-03')
  assert.equal(w.checks.length, 4)
  assert.equal((await ok('/api/money')).margin, 5000)
})
await test('one open claim at a time, within the warranty', async () => {
  const send = (status) => (status ? refused(status, '/api/public/warranty/' + token, 'POST', { what: 'Collar slips' }, out) : ok('/api/public/warranty/' + token, 'POST', { what: 'Collar slips' }, out))
  await send(); await send(409)
  const c = (await floor()).claims[0]
  await ok('/api/claims/' + c.id, 'POST', { outcome: 'repaired' })
  time = new Date('2027-07-01T09:00:00')
  await send(409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('workshop_queue', {})).content[0].text.includes(token)) })
await h.screens([['Money', 'Tied up'], ['Settings', 'Webhooks'], ['Floor', 'Sold lately']], { publicPages: ['/?stock', '/?warranty=' + token] })
await h.done()
