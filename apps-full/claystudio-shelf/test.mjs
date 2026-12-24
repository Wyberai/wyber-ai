import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let M, P, Q, a, b, c
const shelf = () => ok('/api/shelf')
const reserve = (piece, email, status) => { const body = { piece, name: 'N', email }; return status ? refused(status, '/api/public/reserve', 'POST', body, out) : ok('/api/public/reserve', 'POST', body, out) }
const hold = (t) => ok('/api/public/hold/' + t, 'GET', null, out)

await test('one holds, others queue', async () => {
  await ok('/api/makers', 'POST', { name: 'Hana', about: 'a', share: 65 })
  M = (await shelf()).makers[0].id
  for (const name of ['Jar', 'Bowl']) await ok('/api/pieces', 'POST', { maker: M, name, clay: 'c', glaze: 'g', size: 's', colour: '#8fb7a0', price: 10000, food_safe: true })
  ;[P, Q] = (await shelf()).pieces.map((p) => p.id)
  a = (await reserve(P, 'a@example.test')).token
  const second = await reserve(P, 'b@example.test')
  b = second.token
  c = (await reserve(P, 'c@example.test')).token
  assert.equal(second.state, 'queued')
  await reserve(P, 'b@example.test', 409)
})
await test('a lapsed hold passes down the queue', async () => {
  time = new Date('2027-03-03T10:00:00')
  assert.equal((await hold(a)).state, 'lapsed')
  assert.equal((await hold(b)).state, 'holding')
  await ok('/api/public/hold/' + b + '/release', 'POST', {}, out)
  assert.equal((await hold(c)).state, 'holding')
})
await test('sale pays the maker their share', async () => {
  await ok(`/api/pieces/${P}/sell`, 'POST', { price: 9000 })
  await refused(409, `/api/pieces/${P}/sell`, 'POST', {})
  await reserve(P, 'd@example.test', 409)
  assert.equal((await shelf()).makers[0].owed, 5850)
  assert.equal((await ok(`/api/makers/${M}/paid`, 'POST', {})).paid, 5850)
  await refused(409, `/api/makers/${M}/paid`, 'POST', {})
})
await test('withdrawn pieces leave; commissions answered', async () => {
  const t = (await reserve(Q, 'e@example.test')).token
  await ok(`/api/pieces/${Q}/withdraw`, 'POST', {})
  assert.equal((await hold(t)).state, 'missed')
  assert.equal((await ok('/api/public/shelf', 'GET', null, out)).pieces.length, 1)
  await ok('/api/public/commission', 'POST', { maker: M, name: 'F', email: 'f@example.test', brief: 'bowls', budget: 100 }, out)
  const com = (await shelf()).commissions[0]
  await ok(`/api/commissions/${com.id}`, 'POST', { yes: true, reply: 'Gladly' })
  await refused(409, `/api/commissions/${com.id}`, 'POST', { yes: false, reply: 'no' })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('owed_to_makers', {})).content[0].text.includes('Hana')) })
await h.screens([['Makers', 'Commissions'], ['Settings', 'Webhooks'], ['Shelf', 'Sold this month']], { publicPages: ['/?shelf', '/?hold=' + c] })
await h.done()
