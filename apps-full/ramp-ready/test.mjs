import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
let n
const get = () => ok('/api/orders/' + n)
const status = async () => (await ok('/api/fleet'))[0].status

await test('deferrals allow flying until the date', async () => {
  await ok('/api/fleet', 'POST', { reg: 'g-abcd', type: 'T' })
  assert.equal(await status(), 'go')
  n = (await ok('/api/orders', 'POST', { reg: 'G-ABCD', defect: 'Light', category: 'A' }, as)).number
  assert.equal((await get()).due, '2027-03-04')
  assert.equal(await status(), 'go with deferrals')
  time = new Date('2027-03-05T09:00:00')
  assert.equal(await status(), 'no-go')
})
await test('parts wait for stock and need a serial', async () => {
  await ok('/api/parts', 'POST', { pn: 'p1', name: 'Lamp', stock: 0, min: 1 })
  await ok(`/api/orders/${n}/parts`, 'POST', { pn: 'P1', qty: 1 }, as)
  assert.equal((await get()).stage, 'parts wait')
  const u = (await get()).parts[0].id
  await refused(409, `/api/orders/${n}/work`, 'POST', { action: 'done' }, as)
  await refused(409, `/api/used/${u}/fit`, 'POST', { serial: 'S1' }, as)
  await ok('/api/parts', 'POST', { pn: 'P1', name: 'Lamp', stock: 2, min: 1 })
  await refused(400, `/api/used/${u}/fit`, 'POST', {}, as)
  await ok(`/api/used/${u}/fit`, 'POST', { serial: 'S1' }, as)
  assert.equal((await ok('/api/parts'))[0].stock, 1)
  assert.equal((await get()).stage, 'raised')
})
await test('independent certification', async () => {
  await refused(409, `/api/orders/${n}/certify`, 'POST', {})
  await ok(`/api/orders/${n}/work`, 'POST', { action: 'Replaced lamp' })
  await refused(403, `/api/orders/${n}/certify`, 'POST', {}, as)
  await refused(403, `/api/orders/${n}/certify`, 'POST', {})
  await ok(`/api/orders/${n}/work`, 'POST', { action: 'Replaced lamp' }, as)
  await ok(`/api/orders/${n}/certify`, 'POST', {})
  assert.equal(await status(), 'go')
  await refused(409, `/api/orders/${n}/work`, 'POST', { action: 'x' }, as)
})
await test('AOG grounds at once', async () => { await ok('/api/orders', 'POST', { reg: 'G-ABCD', defect: 'Tyre', category: 'AOG' }); assert.equal(await status(), 'no-go') })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('fleet_status', {})).isError) })
await h.screens([['Stores', 'Lamp'], ['Settings', 'Webhooks'], ['Ramp', 'NO-GO']])
await h.done()
