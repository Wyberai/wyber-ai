import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build)
const { test, ok, refused } = h
await h.owner()
const stock = () => ok('/api/stock')
const line = async (i) => (await stock()).lines.find((l) => l.id === i)
const row = (l, counted, sold = 0) => ok('/api/count/row', 'POST', { line: l, counted, sold })

await test('reorder is rounded up to whole packs', async () => {
  assert.equal((await line('gin')).order, 120)
  assert.equal((await line('vodka')).order, 0)
  assert.equal((await line('tonic')).status, 'reorder')
})
await test('a count finds what the till cannot explain', async () => {
  await ok('/api/count', 'POST', {})
  await refused(409, '/api/count', 'POST', {})
  await refused(400, '/api/count/row', 'POST', { line: 'gin', counted: -1 })
  await row('gin', 4, 1)
  await refused(409, '/api/count/close', 'POST', {})
  for (const [l, c] of [['lager', 4], ['ale', 4], ['vodka', 13], ['tonic', 2]]) await row(l, c)
  const r = await ok('/api/count/close', 'POST', {})
  assert.equal(r.loss, -900)
  assert.equal((await line('gin')).on_hand, 40)
})
await test('ordered stock is not ordered twice; short deliveries show', async () => {
  await ok('/api/orders', 'POST', { supplier: 'City Wines' })
  await refused(409, '/api/orders', 'POST', { supplier: 'City Wines' })
  assert.equal((await line('gin')).status, 'on the way')
  const o = (await stock()).orders[0]
  await ok(`/api/orders/${o.id}/receive`, 'POST', { got: { gin: 6 } })
  await refused(409, `/api/orders/${o.id}/receive`, 'POST', {})
  assert.equal((await line('gin')).on_hand, 100)
  assert.equal((await stock()).orders[0].short, true)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.match((await mcp('last_count', {})).content[0].text, /Dry gin/) })
await h.screens([['Count', 'Past counts'], ['Settings', 'Webhooks'], ['Stock', 'Dry gin']])
await h.done()
