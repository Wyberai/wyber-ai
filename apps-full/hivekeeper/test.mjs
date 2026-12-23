import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, assess } from './app.mjs'

let time = new Date('2027-07-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let x
const look = { queen: true, brood: 4, stores: 3 }
const post = (what, body) => ok(`/api/hives/${x}/${what}`, 'POST', body)
const no = (status, what, body) => refused(status, `/api/hives/${x}/${what}`, 'POST', body)
const hive = () => ok('/api/hives/' + x)

await test('assessment puts disease and mites first', async () => {
  assert.equal(assess({ ...look, queen: 1, stores: 1, mites: 3 }, 3).state, 'treat')
  assert.equal(assess({ ...look, queen: 0 }, 3).state, 'watch')
  assert.equal(assess({ ...look, queen: 1, stores: 5 }, 3).state, 'harvest')
})
await test('an inspection sets the state and the next check', async () => {
  const a = (await ok('/api/apiaries', 'POST', { name: 'Home' })).id
  x = (await ok('/api/hives', 'POST', { apiary: a, code: 'a1' })).id
  await refused(409, '/api/hives', 'POST', { apiary: a, code: 'A1' })
  await post('inspect', look)
  assert.equal((await hive()).due, '2027-07-10')
  await post('inspect', { ...look, stores: 1 })
  assert.equal((await hive()).due, '2027-07-06')
  await no(400, 'inspect', { ...look, brood: 9 })
  await no(400, 'inspect', { ...look, date: '2027-08-01' })
})
await test('no harvest inside a withholding period', async () => {
  await post('treat', { product: 'Thymol', start: '2027-06-01', finish: '2027-06-28', withhold: 14 })
  await no(409, 'harvest', { grams: 5000 })
  assert.equal((await hive()).withheldUntil, '2027-07-12')
  time = new Date('2027-07-12T09:00:00')
  await post('harvest', { grams: 5000 })
  assert.equal((await hive()).harvests[0].lot, 'A1-20270712')
  await no(409, 'harvest', { grams: 5000, date: '2027-06-15' })
  await post('harvest', { grams: 100, date: '2027-05-30' })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.match((await mcp('hives_due', {})).content[0].text, /A1/) })
await h.screens([['Records', 'Thymol'], ['Settings', 'Webhooks'], ['Yard', 'A1']])
await h.done()
