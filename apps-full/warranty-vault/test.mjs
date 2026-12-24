import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, coverEnds } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let soon, old, n, token
const list = () => ok('/api/products')
const item = async (i) => (await list()).products.find((p) => p.id === i)
const base = { name: 'Thing', vendor: 'V', price: 10000 }

await test('month ends are handled', async () => { assert.equal(coverEnds('2027-01-31', 1), '2027-02-28'); assert.equal(coverEnds('2028-02-29', 12), '2029-02-28') })
await test('cover states and duplicate serials', async () => {
  soon = (await ok('/api/products', 'POST', { ...base, serial: 'S1', bought: '2026-03-20', months: 12 })).id
  old = (await ok('/api/products', 'POST', { ...base, serial: 'S2', bought: '2025-01-01', months: 12 })).id
  await refused(409, '/api/products', 'POST', { ...base, serial: 'S1', bought: '2026-03-20', months: 12 })
  await refused(400, '/api/products', 'POST', { ...base, serial: 'S3', bought: '2027-09-01', months: 12 })
  assert.equal((await item(soon)).cover, 'ending'); assert.equal((await item(old)).cover, 'expired')
})
await test('warnings go once', async () => {
  await refused(409, '/api/warn', 'POST', {})
  await ok('/api/settings', 'PATCH', { alertEmail: 'x@example.test' })
  assert.equal((await ok('/api/warn', 'POST', {})).sent, 1)
  assert.equal((await ok('/api/warn', 'POST', {})).sent, 0)
})
await test('one open claim, then recovered value', async () => {
  n = (await ok(`/api/products/${soon}/claim`, 'POST', { fault: 'Broken' })).number
  await refused(409, `/api/products/${soon}/claim`, 'POST', { fault: 'Again' })
  await refused(400, '/api/claims/' + n, 'POST', { stage: 'resolved' })
  await ok('/api/claims/' + n, 'POST', { stage: 'resolved', note: 'Replaced', recovered: 10000 })
  await refused(409, '/api/claims/' + n, 'POST', { note: 'x' })
  assert.equal((await list()).summary.recovered, 10000)
})
await test('customers register and claim for their own item', async () => {
  await ok('/api/public/register', 'POST', { name: 'Kettle', serial: 'K1', bought: '2027-02-01', months: 12, holder: 'Cus', holderEmail: 'cus@example.test' }, out)
  token = (await list()).products.find((p) => p.serial === 'K1').token
  const v = await ok('/api/public/item/' + token, 'GET', null, out)
  assert.ok(!('price' in v))
  await ok(`/api/public/item/${token}/claim`, 'POST', { fault: 'Leaks' }, out)
  await refused(409, `/api/public/item/${token}/claim`, 'POST', { fault: 'Leaks' }, out)
  await refused(409, `/api/public/item/${(await item(old)).token}/claim`, 'POST', { fault: 'x' }, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('products', {})).content[0].text; assert.ok(!t.includes(token) && !t.includes('cus@')) })
await h.screens([['Claims', 'Leaks'], ['Settings', 'Webhooks'], ['Vault', 'Kettle']], { publicPages: ['/?register', '/?item=' + token] })
await h.done()
