import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let cook, mid, plate
const circle = () => ok('/api/circle')
const feed = () => ok('/api/public/feed', 'GET', null, out)
const kitchen = (body, status) => (status ? refused(status, '/api/public/cook/' + cook.token, 'POST', body, out) : ok('/api/public/cook/' + cook.token, 'POST', body, out))
const meal = { action: 'post', name: 'Stew', about: 'x', allergens: 'none', price: 800, portions: 3, date: '2027-03-02', opens: '18:00', closes: '20:00' }
const reserve = (qty, who, status) => { const body = { meal: mid, qty, name: who, email: who + '@example.test' }; return status ? refused(status, '/api/public/reserve', 'POST', body, out) : ok('/api/public/reserve', 'POST', body, out) }

await test('only an approved kitchen can offer food', async () => {
  cook = await ok('/api/public/apply', 'POST', { name: 'C', email: 'c@example.test', area: 'North', address: '9 Secret Lane', registration: 'R1' }, out)
  await kitchen(meal, 409)
  await ok('/api/cooks/' + (await circle()).cooks[0].id, 'POST', { state: 'approved' })
  await kitchen(meal)
  await kitchen({ ...meal, date: '2027-02-28' }, 400)
  mid = (await feed()).meals[0].id
})
await test('the address is only shown to someone with a plate', async () => {
  assert.ok(!JSON.stringify(await feed()).includes('Secret'))
  plate = await reserve(2, 'a')
  assert.equal((await ok('/api/public/plate/' + plate.token, 'GET', null, out)).address, '9 Secret Lane')
})
await test('portions run out and nobody double books', async () => {
  await reserve(1, 'a', 409); await reserve(2, 'b', 409); await reserve(1, 'b')
  assert.equal((await feed()).meals[0].stage, 'gone')
})
await test('review only after collection, once', async () => {
  const send = (body, status) => (status ? refused(status, '/api/public/plate/' + plate.token, 'POST', body, out) : ok('/api/public/plate/' + plate.token, 'POST', body, out))
  await send({ action: 'review', stars: 5 }, 409)
  const p = (await ok('/api/public/cook/' + cook.token, 'GET', null, out)).meals[0].plates.find((x) => x.name === 'a')
  await kitchen({ action: 'collected', plate: p.id }, 409)
  time = new Date('2027-03-02T18:30:00')
  await send({ action: 'cancel' }, 409)
  await kitchen({ action: 'collected', plate: p.id })
  await send({ action: 'review', stars: 2, words: 'Cold' })
  await send({ action: 'review', stars: 5 }, 409)
  assert.equal((await circle()).poor[0].words, 'Cold')
})
await test('pausing a kitchen cancels what is coming', async () => {
  time = new Date('2027-03-02T10:00:00')
  await kitchen({ ...meal, date: '2027-03-03' })
  mid = (await feed()).meals.find((m) => m.date === '2027-03-03').id
  const t = await reserve(1, 'z')
  await ok('/api/cooks/' + (await circle()).cooks[0].id, 'POST', { state: 'paused' })
  assert.equal((await ok('/api/public/plate/' + t.token, 'GET', null, out)).address, null)
  assert.equal((await feed()).meals.length, 0)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('kitchens', {})).content[0].text; assert.ok(!t.includes('Secret') && !t.includes(cook.token)) })
await h.screens([['On offer', 'Circle share'], ['Settings', 'Webhooks'], ['Kitchens', 'North']], { publicPages: ['/?eat', '/?join', '/?cook=' + cook.token, '/?plate=' + plate.token] })
await h.done()
