import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let calathea, token, own
const finder = (q) => ok('/api/public/plants?' + q, 'GET', null, out)
const shop = () => ok('/api/shop')
const reserve = (who, status) => { const body = { plant: calathea, name: who, email: who + '@example.test', room: 'r' }; return status ? refused(status, '/api/public/reserve', 'POST', body, out) : ok('/api/public/reserve', 'POST', body, out) }
const act = (body, status) => (status ? refused(status, '/api/public/home/' + token, 'POST', body, out) : ok('/api/public/home/' + token, 'POST', body, out))

await test('the finder says no, and why', async () => {
  const dim = (await finder('light=0')).plants
  assert.equal(dim.find((p) => p.name === 'Aloe').why, 'not enough light')
  assert.ok(dim.find((p) => p.name === 'Snake plant').fits)
  const pets = (await finder('light=2&pets=1')).plants
  assert.match(pets.find((p) => p.name === 'Monstera').why, /pets/)
  calathea = pets.find((p) => p.name === 'Calathea').id
})
await test('stock cannot be oversold and cancelling returns it', async () => {
  await reserve('a'); await reserve('b'); await reserve('c', 409)
  await ok('/api/reserved/' + (await shop()).reserved[1].id, 'POST', { step: 'cancelled' })
  await reserve('c')
})
await test('watering diary and one reminder each time', async () => {
  const sent = (await ok('/api/outbox')).find((m) => m.recipient === 'a@example.test')
  token = sent.body.split('home=')[1]
  own = (await ok('/api/public/home/' + token, 'GET', null, out)).plants[0].id
  await act({ plant: own, action: 'watered' }, 409)
  await ok('/api/reserved/' + (await shop()).reserved[0].id, 'POST', { step: 'collected' })
  assert.equal((await ok('/api/remind', 'POST', {})).sent, 0)
  time = new Date('2027-03-07T09:00:00')
  assert.equal((await ok('/api/remind', 'POST', {})).sent, 1)
  assert.equal((await ok('/api/remind', 'POST', {})).sent, 0)
  assert.equal((await act({ plant: own, action: 'watered' })).plants[0].due, '2027-03-12')
})
await test('questions are answered and losses counted', async () => {
  await act({ plant: own, action: 'ask', question: 'Brown edges?' })
  await act({ plant: own, action: 'ask', question: 'Again?' }, 409)
  await ok('/api/questions/' + (await shop()).questions[0].id, 'POST', { answer: 'Use rain water.' })
  assert.equal((await ok('/api/public/home/' + token, 'GET', null, out)).plants[0].questions[0].answer, 'Use rain water.')
  await act({ plant: own, action: 'lost' })
  assert.equal((await shop()).survival[0].lost, 1)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('plants_for_room', { light: 1 })).content[0].text.includes('example.test')) })
await h.screens([['Plants', 'What survives'], ['Settings', 'Webhooks'], ['Shop', 'Use rain water']], { publicPages: ['/?plants', '/?home=' + token] })
await h.done()
