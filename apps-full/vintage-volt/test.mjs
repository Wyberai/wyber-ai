import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, CHECKS } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let unit, token
const bench = () => ok('/api/bench')
const one = async () => (await bench()).units.find((u) => u.id === unit)
const shop = () => ok('/api/public/units', 'GET', null, out)
const reserve = (status) => { const body = { unit, name: 'N', email: 'n@example.test' }; return status ? refused(status, '/api/public/reserve', 'POST', body, out) : ok('/api/public/reserve', 'POST', body, out) }
const pass = (checks, status) => (status ? refused(status, `/api/units/${unit}/pass`, 'POST', { checks, price: 20000 }) : ok(`/api/units/${unit}/pass`, 'POST', { checks, price: 20000 }))
const work = () => ok(`/api/units/${unit}/work`, 'POST', { done: 'recap', part_cost: 1000, minutes: 60 })

await test('nothing is listed until every check passes', async () => {
  await ok('/api/units', 'POST', { serial: 'x1', maker: 'M', model: 'O', kind: 'amp', year: 1975, grade: 'B', cost: 5000 })
  await refused(409, '/api/units', 'POST', { serial: 'X1', maker: 'M', model: 'O', kind: 'amp', year: 1975, grade: 'B', cost: 1 })
  unit = (await bench()).units[0].id
  assert.equal((await shop()).units.length, 0)
  await work()
  await pass(CHECKS.slice(1), 409)
  await pass(CHECKS)
  assert.equal((await one()).margin, 14000)
  assert.ok(!('cost' in (await shop()).units[0]) && !('margin' in (await shop()).units[0]))
})
await test('later work voids the test', async () => {
  await work()
  assert.equal((await one()).state, 'bench')
  await reserve(409)
  await pass(CHECKS)
})
await test('one buyer; holds lapse', async () => {
  await reserve()
  await reserve(409)
  time = new Date('2027-03-05T10:00:00')
  assert.equal((await one()).state, 'tested')
  token = (await reserve()).token
})
await test('sold with a warranty that faults are judged against', async () => {
  await refused(409, `/api/public/sale/${token}/fault`, 'POST', { what: 'hum' }, out)
  await ok(`/api/sales/${(await bench()).holds[0].id}/sold`, 'POST', {})
  await ok(`/api/public/sale/${token}/fault`, 'POST', { what: 'hum' }, out)
  time = new Date('2028-03-05T10:00:00')
  await ok(`/api/public/sale/${token}/fault`, 'POST', { what: 'crackle' }, out)
  assert.deepEqual((await bench()).faults.map((f) => f.in_warranty).sort(), [0, 1])
  await ok(`/api/faults/${(await bench()).faults[0].id}/fixed`, 'POST', { answer: 'resoldered' })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('bench_queue', {})).content[0].text.includes('example.test')) })
await h.screens([['Sales', 'Faults'], ['Settings', 'Webhooks'], ['Bench', 'Book in']], { publicPages: ['/?shop', '/?mine=' + token] })
await h.done()
