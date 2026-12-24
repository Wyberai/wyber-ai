import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
let b, q
const get = () => ok('/api/bids/' + b)
const scores = async (n) => Object.fromEntries((await ok('/api/bids')).criteria.map((c) => [c, n]))

await test('a poor fit needs a reason', async () => {
  b = (await ok('/api/bids', 'POST', { title: 'T', buyer: 'B', deadline: '2027-03-20', value: 100000 })).id
  await refused(409, `/api/bids/${b}/decide`, 'POST', { go: true })
  assert.equal((await ok(`/api/bids/${b}/score`, 'POST', { scores: await scores(2) })).fit, 40)
  await refused(409, `/api/bids/${b}/decide`, 'POST', { go: true })
  await ok(`/api/bids/${b}/decide`, 'POST', { go: true, reason: 'Foot in the door' })
})
await test('word limits and approval', async () => {
  await ok(`/api/bids/${b}/questions`, 'POST', { question: 'Why?', limit: 10, weight: 100 })
  q = (await get()).items[0].id
  await ok('/api/questions/' + q, 'POST', { answer: 'word '.repeat(12), take: true }, as)
  await refused(409, '/api/questions/' + q, 'POST', { approve: true })
  await ok('/api/questions/' + q, 'POST', { answer: 'word '.repeat(8) }, as)
  await refused(403, '/api/questions/' + q, 'POST', { approve: true }, as)
  await ok('/api/questions/' + q, 'POST', { approve: true })
  assert.equal((await get()).stage, 'review'); assert.equal((await get()).ready, 100)
  await ok('/api/questions/' + q, 'POST', { answer: 'changed words here' }, as)
  assert.equal((await get()).items[0].status, 'drafted')
  await ok('/api/questions/' + q, 'POST', { approve: true })
})
await test('margin floor blocks submission', async () => {
  await refused(409, `/api/bids/${b}/submit`, 'POST', {})
  await ok(`/api/bids/${b}/lines`, 'POST', { item: 'Work', qty: 2, cost: 4500, price: 5000 })
  assert.deepEqual((await get()).problems, ['Margin 10% is below 15%'])
  await ok('/api/lines/' + (await get()).pricing.lines[0].id, 'DELETE')
  await ok(`/api/bids/${b}/lines`, 'POST', { item: 'Work', qty: 2, cost: 3000, price: 5000 })
  await ok(`/api/bids/${b}/submit`, 'POST', {})
  assert.equal((await get()).value, 10000)
  await refused(409, '/api/questions/' + q, 'POST', { answer: 'late' })
})
await test('results make the win rate', async () => {
  await refused(400, `/api/bids/${b}/outcome`, 'POST', { outcome: 'won' })
  await ok(`/api/bids/${b}/outcome`, 'POST', { outcome: 'won', reason: 'Price' })
  const r = (await ok('/api/bids')).record
  assert.equal(r.rate, 100); assert.equal(r.value, 10000)
})
await test('MCP can draft but not approve', async () => { const mcp = await h.mcp(); assert.ok((await mcp('draft_answer', { questionId: q, answer: 'x' })).isError) })
await h.screens([['Answer library', 'Save to library'], ['Settings', 'Webhooks'], ['Bids', 'Win rate']])
await h.done()
