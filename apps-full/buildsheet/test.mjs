import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const add = (number, kind, cost = 0, o) => ok('/api/parts', 'POST', { number, name: number, kind, cost }, o)
const line = (p, child, qty) => ok(`/api/parts/${p}/line`, 'POST', { child, qty })
const get = (n) => ok('/api/parts/' + n)

await test('writers cannot approve their own part', async () => {
  await add('R1', 'part', 10, as)
  await refused(403, '/api/parts/R1/approve', 'POST', {}, as)
  await ok('/api/parts/R1/approve', 'POST', {})
  await refused(409, '/api/parts', 'POST', { number: 'r1', name: 'x', kind: 'part' })
})
await test('quantities and costs roll up through assemblies', async () => {
  await add('TOP', 'assembly'); await add('SUB', 'assembly'); await add('C1', 'part', 5)
  await line('SUB', 'R1', 3); await line('TOP', 'SUB', 2); await line('TOP', 'R1', 1); await line('TOP', 'C1', 1)
  const t = await get('TOP')
  assert.equal(t.rollup, 7 * 10 + 5)
  assert.equal(t.flat.find((r) => r.number === 'R1').qty, 7)
  await refused(409, '/api/parts/SUB/line', 'POST', { child: 'TOP', qty: 1 })
})
await test('release needs approved parts and freezes them', async () => {
  await refused(409, '/api/parts/TOP/release', 'POST', { note: 'x' })
  await ok('/api/parts/C1/approve', 'POST', {})
  await refused(403, '/api/parts/TOP/release', 'POST', { note: 'x' }, as)
  assert.equal((await ok('/api/parts/TOP/release', 'POST', { note: 'first' })).rev, 1)
  await line('SUB', 'R1', 4); await line('TOP', 'C1', 0)
  const t = await get('TOP')
  assert.equal(t.releases[0].cost, 75)
  assert.deepEqual(t.drift.map((d) => [d.number, d.change]), [['C1', 'removed'], ['R1', 'quantity']])
})
await test('obsolete parts cannot be added', async () => {
  assert.deepEqual((await ok('/api/parts/R1/obsolete', 'POST', {})).usedIn, ['SUB', 'TOP'])
  await add('X', 'assembly')
  await refused(409, '/api/parts/X/line', 'POST', { child: 'R1', qty: 1 })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.match((await mcp('drift', {})).content[0].text, /TOP/) })
await h.screens([['Settings', 'Webhooks'], ['Parts', 'TOP']])
await h.done()
