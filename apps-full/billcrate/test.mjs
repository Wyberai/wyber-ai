import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, totals } from './app.mjs'

let clock = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
let draft, sent, token
const lines = [{ description: 'Shelving', quantity: 2.5, price: 10000, taxRate: 10 }, { description: 'Delivery', quantity: 1, price: 3000, taxRate: 0 }]

await test('totals: discount comes off before tax', () => assert.deepEqual(totals([{ quantity: 2, price: 5000, tax_rate: 10 }], 50), { subtotal: 10000, discountAmount: 5000, tax: 500, total: 5500 }))
await test('draft, edit, no number yet', async () => {
  draft = (await ok('/api/invoices', 'POST', { clientId: 'c1', lines })).id
  const i = await ok('/api/invoices/' + draft)
  assert.equal(i.total, 25000 + 2500 + 3000); assert.equal(i.number, null)
  await ok('/api/invoices/' + draft, 'PUT', { clientId: 'c1', lines, discount: 10 })
  assert.equal((await ok('/api/invoices/' + draft)).total, 25000 - 2500 + 2250 + 3000 - 300)
})
await test('bad lines refused', async () => {
  for (const bad of [[], [{ description: '', quantity: 1, price: 1 }], [{ description: 'x', quantity: -1, price: 1 }], [{ description: 'x', quantity: 1, price: 1.5 }]]) await refused(400, '/api/invoices', 'POST', { clientId: 'c1', lines: bad })
})
await test('sending numbers it and locks it', async () => {
  sent = await ok(`/api/invoices/${draft}/send`, 'POST', {})
  token = sent.token
  assert.equal(sent.number, 'INV-1001')
  await refused(409, '/api/invoices/' + draft, 'PUT', { clientId: 'c1', lines })
  await refused(409, '/api/invoices/' + draft, 'DELETE')
  await refused(409, `/api/invoices/${draft}/send`, 'POST', {})
})
await test('client link works signed out; drafts stay private', async () => {
  const view = await ok('/api/public/invoice/' + token, 'GET', null, { cookie: '' })
  assert.equal(view.number, 'INV-1001')
  await refused(404, '/api/public/invoice/nope', 'GET', null, { cookie: '' })
  await refused(401, '/api/invoices', 'GET', null, { cookie: '' })
})
await test('part payment, no overpayment, then paid', async () => {
  await ok(`/api/invoices/${draft}/payments`, 'POST', { amount: 1000 })
  await refused(400, `/api/invoices/${draft}/payments`, 'POST', { amount: sent.total })
  const paid = await ok(`/api/invoices/${draft}/payments`, 'POST', { amount: sent.total - 1000 })
  assert.equal(paid.status, 'paid'); assert.equal(paid.balance, 0)
  await refused(409, `/api/invoices/${draft}/payments`, 'POST', { amount: 1 })
})
await test('repeats and reminders run once', async () => {
  const id = (await ok('/api/invoices', 'POST', { clientId: 'c2', lines, repeatDays: 30, due: '2027-03-10' })).id
  await ok(`/api/invoices/${id}/send`, 'POST', {})
  clock = new Date('2027-04-02T09:00:00')
  assert.deepEqual(await ok('/api/daily', 'POST', {}), { raised: 1, chased: 1 })
  assert.deepEqual(await ok('/api/daily', 'POST', {}), { raised: 0, chased: 0 })
  assert.equal((await ok('/api/invoices')).length, 3)
})
await test('report splits late money by age', async () => {
  await ok('/api/expenses', 'POST', { supplier: 'Timber Co', category: 'Materials', amount: 4200 })
  const r = await ok('/api/report')
  assert.equal(r.outstanding, r.aging.reduce((n, a) => n + a.value, 0))
  assert.ok(r.aging[1].value > 0); assert.equal(r.spent, 4200)
})
await test('staff can bill but not void or see reports', async () => {
  const as = { cookie: await h.staff() }
  await ok('/api/invoices', 'GET', null, as)
  await refused(403, '/api/report', 'GET', null, as)
  await refused(403, `/api/invoices/${draft}/void`, 'POST', {}, as)
})
await test('MCP can draft and send', async () => {
  const mcp = await h.mcp()
  const made = await mcp('draft_invoice', { clientId: 'c1', lines })
  assert.ok(!made.isError)
  assert.ok(!(await mcp('send_invoice', { id: JSON.parse(made.content[0].text).id })).isError)
  assert.equal((await mcp('record_payment', { id: 'none', amount: 1 })).isError, true)
})
await h.screens([['Clients', 'Harper'], ['Expenses', 'Timber Co'], ['Reports', 'Owed to you'], ['Settings', 'Webhooks'], ['Invoices', 'INV-1001']], { publicPages: ['/?invoice=' + token], extra: async ({ click, has, shot }) => { await click('INV-1001', 'td'); await has('How to pay'); await shot('billcrate-invoice') } })
await h.done()
