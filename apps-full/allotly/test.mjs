import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
const tokens = {}
const site = () => ok('/api/site')
const plot = async (c) => (await site()).plots.find((p) => p.code === c)
const at = (d) => { time = new Date(d + 'T09:00:00') }
const answer = (who, accept) => ok('/api/public/me/' + tokens[who], 'POST', { accept }, out)
const post = (code, what, body) => ok(`/api/plots/${code}/${what}`, 'POST', body ?? {})

await test('the longest waiting is offered first', async () => {
  for (const n of ['a', 'b', 'c']) { await ok('/api/public/apply', 'POST', { name: n, email: n + '@example.test' }, out); time = new Date(time.getTime() + 60000) }
  const outbox = await ok('/api/outbox')
  for (const n of ['a', 'b', 'c']) tokens[n] = outbox.find((m) => m.recipient === n + '@example.test').body.match(/\?me=([\w-]+)/)[1]
  await refused(409, '/api/public/apply', 'POST', { name: 'a', email: 'a@example.test' }, out)
  assert.equal((await post('P01', 'offer')).name, 'a')
  await refused(409, '/api/plots/P01/offer', 'POST', {})
  assert.equal((await post('P02', 'offer')).name, 'b')
})
await test('declining moves you back; lapsed offers free the plot', async () => {
  await answer('b', false)
  assert.deepEqual((await site()).waiting.map((w) => w.name), ['c', 'b'])
  at('2027-03-20')
  assert.equal((await plot('P01')).stage, 'vacant')
  assert.deepEqual((await site()).waiting.map((w) => w.name), ['c', 'b', 'a'])
  await refused(409, '/api/public/me/' + tokens.a, 'POST', { accept: true }, out)
})
await test('accepting charges the year once', async () => {
  await post('P01', 'offer'); await answer('c', true)
  assert.equal((await plot('P01')).owes, 3500)
  assert.equal((await ok('/api/rent', 'POST', {})).raised, 0)
  at('2028-01-05')
  assert.equal((await ok('/api/rent', 'POST', {})).raised, 1)
})
await test('neglect needs a warning and time', async () => {
  await refused(409, '/api/plots/P01/release', 'POST', { reason: 'neglect' })
  await post('P01', 'inspect', { care: 'poor', note: 'Weeds' })
  await refused(409, '/api/plots/P01/release', 'POST', { reason: 'neglect' })
  at('2028-03-10')
  await post('P01', 'release', { reason: 'neglect' })
  assert.equal((await plot('P01')).stage, 'vacant')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('waiting_list', {})).content[0].text.includes(tokens.a)) })
await h.screens([['Rent', 'c'], ['Settings', 'Webhooks'], ['Plots', 'P01']], { publicPages: ['/?apply', '/?me=' + tokens.a] })
await h.done()
