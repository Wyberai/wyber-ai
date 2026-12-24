import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-05-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let F, token, C, sam
const out = { cookie: '' }
const mine = () => ok('/api/public/client/' + token, 'GET', null, out)
const act = (b) => ok('/api/public/client/' + token, 'POST', b, out)

await test('one call per slot, then a fixed fee', async () => {
  F = await ok('/api/public/firm', 'GET', null, out)
  const body = { name: 'Ness', kind: 'Sole trader', call: F.calls[0], phone: '1', email: 'n@example.test' }
  token = (await ok('/api/public/clients', 'POST', body, out)).token
  await refused(409, '/api/public/clients', 'POST', body, out)
  await refused(409, '/api/public/client/' + token, 'POST', { what: 'profit', month: '2027-05', profit: 1 }, out)
  C = (await ok('/api/office')).clients[0].id
  sam = await h.staff()
  await refused(403, `/api/clients/${C}/plan`, 'POST', { plan: F.plans[0].id, rate: 25 }, { cookie: sam })
  await ok(`/api/clients/${C}/plan`, 'POST', { plan: F.plans[0].id, rate: 25 })
})
await test('set aside counts this tax year only', async () => {
  await act({ what: 'profit', month: '2027-03', profit: 900000 })
  await act({ what: 'profit', month: '2027-04', profit: 100000 })
  await act({ what: 'profit', month: '2027-05', profit: 100000 })
  const v = await act({ what: 'profit', month: '2027-05', profit: 200000 })
  assert.deepEqual([v.aside.profit, v.aside.set_aside], [300000, 75000])
  await refused(400, '/api/public/client/' + token, 'POST', { what: 'profit', month: '2027-06', profit: 1 }, out)
})
await test('records before filing; next year appears', async () => {
  await ok(`/api/clients/${C}/filings`, 'POST', { what: 'Return', due: '2027-05-31', every: 12, needs: 'Statements\nReceipts' }, { cookie: sam })
  const f = (await mine()).filings[0]
  await refused(409, `/api/filings/${f.id}/file`, 'POST', {})
  assert.equal((await ok('/api/remind', 'POST', {})).sent, 1)
  for (const r of f.records) await act({ what: 'sent', record: r.id })
  await ok(`/api/filings/${f.id}/file`, 'POST', {}, { cookie: sam })
  const list = (await mine()).filings
  assert.deepEqual([list.length, list[0].due, list[0].records.length, list[1].filed], [2, '2028-05-31', 2, '2027-05-10'])
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('filing_dates', {})).content[0].text.includes('@')) })
await ok(`/api/clients/${C}/filings`, 'POST', { what: 'VAT', due: '2027-06-07', every: 3, needs: 'Invoices' })
await h.screens([['Clients', 'Ness'], ['Fees', 'Payroll'], ['Admin', 'API keys'], ['Dates', 'VAT']], { start: '/?admin', publicPages: ['/?client=' + token] })
await h.done()
