import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-06-01T10:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let bid, mince, token
const counter = () => ok('/api/public/counter', 'GET', null, out)
const order = (items, collect, status) => { const body = { name: 'N', email: 'n@example.test', collect, items }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }
const shop = () => ok('/api/shop')

await test('batches name the animal; ready and use-by hold', async () => {
  await ok('/api/settings', 'PATCH', { openDays: '0,1,2,3,4,5,6' })
  await refused(400, '/api/batches', 'POST', { code: 'B1', animal: 'a', farm: 'f', ready: '2027-06-10', use_by: '2027-06-09' })
  await ok('/api/batches', 'POST', { code: 'B1', animal: 'Steer 1', farm: 'Top field', ready: '2027-06-05', use_by: '2027-06-15' })
  bid = (await shop()).batches[0].id
  await ok(`/api/batches/${bid}/cuts`, 'POST', { name: 'Mince', grams: 500, per_kilo: 1200, packs: 5 })
  const b = (await counter()).batches[0]
  mince = b.cuts[0].id
  assert.deepEqual([b.stage, b.cuts[0].about], ['next week', 600])
  await order({ [mince]: 1 }, '2027-06-04', 409)
  await order({ [mince]: 1 }, '2027-06-15', 409)
  token = (await order({ [mince]: 4 }, '2027-06-08')).token
  await order({ [mince]: 2 }, '2027-06-08', 409)
  await refused(409, `/api/batches/${bid}/cuts`, 'POST', { name: 'Mince', grams: 500, per_kilo: 1200, packs: 3 })
})
await test('priced by real weight; scale slips caught', async () => {
  const o = (await shop()).orders[0]
  await refused(409, `/api/orders/${o.id}/collect`, 'POST', {})
  await refused(400, `/api/orders/${o.id}/weigh`, 'POST', { weights: { [o.lines[0].id]: 200 } })
  await ok(`/api/orders/${o.id}/weigh`, 'POST', { weights: { [o.lines[0].id]: 2100 } })
  assert.equal((await ok('/api/public/order/' + token, 'GET', null, out)).total, 2520)
  await refused(409, `/api/public/order/${token}/cancel`, 'POST', {}, out)
})
await test('recall tells buyers and stops sale', async () => {
  assert.equal((await ok(`/api/batches/${bid}/recall`, 'POST', { why: 'label error' })).told, 1)
  assert.equal((await counter()).batches.length, 0)
  await order({ [mince]: 1 }, '2027-06-08', 409)
  assert.equal((await ok('/api/public/order/' + token, 'GET', null, out)).lines[0].recalled, 'label error')
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('trace', { code: 'b1' })).content[0].text; assert.ok(t.includes('MF101') && !t.includes('example.test')) })
await h.screens([['Batches', 'New batch'], ['Settings', 'Webhooks'], ['Orders', 'MF101']], { publicPages: ['/?counter', '/?order=' + token] })
await h.done()
