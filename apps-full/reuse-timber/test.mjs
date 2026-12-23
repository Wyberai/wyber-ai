import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let S, token
const post = (path, body, status) => (status ? refused(status, path, 'POST', body, out) : ok(path, 'POST', body, out))
const yard = () => ok('/api/yard')
const hold = (qty, status) => post('/api/public/hold', { name: 'N', email: 'n@example.test', items: [{ stack: S, qty }] }, status)

await test('stack with a history; price per board', async () => {
  await ok('/api/stacks', 'POST', { species: 'Oak', from: 'Chapel', year: 1890, width: 140, thick: 22, length: 2000, count: 5, per_metre: 1000, nails: true, treated: 'none' })
  const s = (await ok('/api/public/yard', 'GET', null, out)).stacks[0]
  S = s.id
  assert.deepEqual([s.each, s.free], [2000, 5])
})
await test('cut list fits boards and reports what is missing', async () => {
  const p = await post('/api/public/plan', { cuts: [{ length: 900, width: 100, thick: 20, qty: 5 }, { length: 3000, width: 100, thick: 20, qty: 1 }] })
  assert.deepEqual([p.boards.length, p.total, p.missing.length], [3, 6000, 1])
  assert.deepEqual(p.boards[0].cuts, [900, 900])
})
await test('holds reserve boards and lapse', async () => {
  token = (await hold(4)).token
  await hold(2, 409)
  await refused(409, `/api/stacks/${S}/count`, 'POST', { count: 3 })
  time = new Date('2027-03-06T09:00:00')
  assert.equal((await ok('/api/public/hold/' + token, 'GET', null, out)).state, 'lapsed')
  await hold(5)
})
await test('collection takes them out of the yard', async () => {
  const x = (await yard()).holds.find((h_) => h_.state === 'held')
  await ok(`/api/holds/${x.id}/collected`, 'POST', {})
  await refused(409, `/api/holds/${x.id}/collected`, 'POST', {})
  const d = await yard()
  assert.deepEqual([d.stacks[0].stage, d.takings], ['gone', 10000])
})
await test('MCP', async () => { await ok('/api/stacks', 'POST', { species: 'Iroko', from: 'Benches', year: 1962, width: 190, thick: 40, length: 1800, count: 3, per_metre: 3000, treated: 'oil' }); const mcp = await h.mcp(); assert.ok((await mcp('timber_in_yard', {})).content[0].text.includes('Benches')) })
await h.screens([['New stack', 'Where it came from'], ['Settings', 'Webhooks'], ['Yard', 'Collected to date']], { publicPages: ['/?yard', '/?hold=' + token] })
await h.done()
