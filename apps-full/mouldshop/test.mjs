import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const post = (code, what, body, status) => (status ? refused(status, `/api/moulds/${code}/${what}`, 'POST', body) : ok(`/api/moulds/${code}/${what}`, 'POST', body))
const tool = (c) => ok('/api/moulds/' + c)
const add = (code, o = {}) => ok('/api/moulds', 'POST', { code, part: 'P', customer: 'C', cavities: 2, tonnage: 100, every: 1000, life: 100000, rack: 'A1', ...o })

await test('a tool goes only on a free press that is big enough', async () => {
  await add('t1'); await add('T2', { tonnage: 80 })
  await post('T1', 'mount', { press: 'IM-80' }, 409)
  await post('T1', 'mount', { press: 'IM-160' })
  await post('T2', 'mount', { press: 'IM-160' }, 409)
})
await test('runs count shots, good parts and scrap', async () => {
  await post('T1', 'run', { shots: 10, scrap: 21 }, 400)
  await post('T1', 'run', { shots: 1000, scrap: 100 })
  const t = await tool('T1')
  assert.deepEqual([t.shots, t.due, t.runs[0].good], [1000, true, 1900])
  assert.equal((await ok('/api/floor')).scrap[0].rate, 5)
})
await test('overdue tools cannot run until serviced', async () => {
  await post('T1', 'serviced', { what: 'x' }, 409)
  await post('T1', 'pull', { what: 'Flash on parting line' })
  await post('T1', 'mount', { press: 'IM-160' }, 409)
  await post('T1', 'service', { what: 'Due' })
  await post('T1', 'serviced', { what: 'Cleaned and vented' })
  await post('T1', 'mount', { press: 'IM-160' })
  assert.equal((await tool('T1')).toService, 1000)
})
await test('a retired tool stays retired', async () => {
  await post('T1', 'retire', { what: 'x' }, 409)
  await post('T2', 'retire', { what: 'Cracked' })
  await post('T2', 'mount', { press: 'IM-80' }, 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.match((await mcp('tools_status', {})).content[0].text, /IM-160/) })
await h.screens([['Settings', 'Webhooks'], ['Shop floor', 'T1']])
await h.done()
