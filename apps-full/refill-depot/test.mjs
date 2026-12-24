import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let oats, lentils, token, sale
const counter = () => ok('/api/counter')
const bin = async (gid) => (await counter()).goods.find((g) => g.id === gid)
const sell = (lines, extra = {}, status) => { const body = { method: 'card', lines, ...extra }; return status ? refused(status, '/api/sales', 'POST', body) : ok('/api/sales', 'POST', body) }

await test('only the contents are charged; the jar remembers its weight', async () => {
  const d = await counter()
  oats = d.goods.find((g) => g.name === 'Porridge oats').id; lentils = d.goods.find((g) => g.name === 'Red lentils').id
  await sell([{ goods: oats, jar: 'j1', gross: 900 }], {}, 400)
  const r = await sell([{ goods: oats, jar: 'j1', tare: 400, gross: 1400 }])
  assert.equal(r.total, 320)
  assert.equal((await sell([{ goods: oats, jar: 'J1', gross: 900 }])).total, 160)
  await sell([{ goods: oats, jar: 'J1', gross: 400 }], {}, 400)
  assert.equal((await bin(oats)).grams, 14500)
})
await test('a bin cannot go below empty; a failed line sells nothing', async () => {
  await sell([{ goods: oats, gross: 100, tare: 0 }, { goods: lentils, gross: 3001, tare: 0 }], {}, 409)
  assert.equal((await bin(oats)).grams, 14500)
})
await test('rewards and credit for members; void puts it back', async () => {
  token = (await ok('/api/public/join', 'POST', { name: 'M', email: 'm@example.test' }, out)).token
  await ok('/api/settings', 'PATCH', { rewardEvery: '2', reward: '100' })
  await sell([{ goods: oats, jar: 'J9', tare: 0, gross: 1000 }], { member: 'm@example.test' })
  await sell([{ goods: oats, jar: 'J9', gross: 1000 }], { member: 'm@example.test' })
  assert.equal((await ok('/api/public/me/' + token, 'GET', null, out)).credit, 100)
  sale = await sell([{ goods: oats, jar: 'J9', gross: 500 }], { member: 'm@example.test' })
  assert.deepEqual([sale.total, sale.used, sale.due], [160, 100, 60])
  const before = (await bin(oats)).grams
  await ok(`/api/sales/${sale.id}/void`, 'POST', {})
  await refused(409, `/api/sales/${sale.id}/void`, 'POST', {})
  assert.equal((await bin(oats)).grams, before + 500)
  assert.equal((await ok('/api/public/me/' + token, 'GET', null, out)).credit, 100)
})
await test('deliveries keep batch and date; expired stock cannot be sold', async () => {
  await refused(409, '/api/intake', 'POST', { goods: lentils, grams: 100, batch: 'OLD', best_before: '2027-02-01', supplier: 's' })
  await refused(409, '/api/intake', 'POST', { goods: lentils, grams: 99999, batch: 'B', supplier: 's' })
  await ok('/api/intake', 'POST', { goods: lentils, grams: 1000, batch: 'B7', best_before: '2027-03-05', supplier: 's' })
  await sell([{ goods: lentils, gross: 200, tare: 0 }], { member: 'm@example.test' })
  assert.equal((await ok('/api/recall?batch=B7')).sales.length, 1)
  time = new Date('2027-03-06T10:00:00')
  await sell([{ goods: lentils, gross: 200, tare: 0 }], {}, 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('bin_levels', {})).content[0].text.includes('Porridge')) })
await h.screens([['Bins', 'Deliveries'], ['Settings', 'Webhooks'], ['Scale', 'Today']], { publicPages: ['/?bins', '/?me=' + token] })
await h.done()
