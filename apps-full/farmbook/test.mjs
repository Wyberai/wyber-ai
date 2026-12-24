import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-08-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let c
const sow = (body) => ok('/api/fields/f1/sow', 'POST', body)

await test('one crop at a time', async () => {
  c = (await sow({ crop: 'Wheat', family: 'cereal', sown: '2027-03-01' })).id
  await refused(409, '/api/fields/f1/sow', 'POST', { crop: 'Peas', family: 'legume', sown: '2027-04-01' })
})
await test('spray rules and waiting periods', async () => {
  const s = { product: 'F', rate: '1 L/ha', date: '2027-07-20', waitDays: 21, wind: 8 }
  await refused(409, `/api/crops/${c}/spray`, 'POST', { ...s, wind: 30 })
  await refused(400, `/api/crops/${c}/spray`, 'POST', { ...s, date: '2027-02-01' })
  await ok(`/api/crops/${c}/spray`, 'POST', s)
  await refused(409, `/api/crops/${c}/harvest`, 'POST', { date: '2027-08-01', tonnes: 40, price: 20000 })
})
await test('harvest, yield and margin', async () => {
  const d = (await ok('/api/fields/f2/sow', 'POST', { crop: 'Oats', family: 'cereal', sown: '2027-03-01' })).id
  await ok(`/api/crops/${d}/cost`, 'POST', { what: 'Seed', amount: 100000 })
  await ok(`/api/crops/${d}/harvest`, 'POST', { date: '2027-07-30', tonnes: 49, price: 20000 })
  const [s] = await ok('/api/seasons')
  assert.equal(s.margin, 880000); assert.equal(s.yieldPerHa, 5)
})
await test('rotation warns, and can be overruled', async () => {
  await refused(409, '/api/fields/f2/sow', 'POST', { crop: 'Barley', family: 'cereal', sown: '2027-08-01' })
  await ok('/api/fields/f2/sow', 'POST', { crop: 'Barley', family: 'cereal', sown: '2027-08-01', anyway: true })
})
await test('dry-ground jobs need confirming', async () => {
  await ok('/api/tasks', 'POST', { fieldId: 'f1', title: 'Drill', due: '2027-07-01', dry: true })
  const [t] = await ok('/api/tasks')
  assert.equal(t.late, true)
  await refused(409, `/api/tasks/${t.id}/move`, 'POST', { state: 'under way' })
  await ok(`/api/tasks/${t.id}/move`, 'POST', { state: 'under way', dryToday: true })
  await ok(`/api/tasks/${t.id}/move`, 'POST', { state: 'logged' })
  await refused(409, `/api/tasks/${t.id}/move`, 'POST', { state: 'ready' })
})
await test('staff cannot see margins', async () => { const as = { cookie: await h.staff() }; await refused(403, '/api/seasons', 'GET', null, as) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('fields', {})).isError) })
await h.screens([['Jobs', 'Drill'], ['Seasons', 'Oats'], ['Settings', 'Webhooks'], ['Fields', 'River Field']])
await h.done()
