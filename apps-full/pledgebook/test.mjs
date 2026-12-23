import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, nextMonth } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T10:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
const p = { campaignId: 'c1', name: 'Zed Quiet', email: 'z@example.test', amount: 10000, anonymous: true }
let one, monthly

await test('month ends stay month ends', () => { assert.equal(nextMonth('2027-01-31'), '2027-02-28'); assert.equal(nextMonth('2027-12-15'), '2028-01-15') })
await test('public pledges, and anonymous names stay hidden', async () => {
  await ok('/api/public/pledge', 'POST', p, out)
  await refused(400, '/api/public/pledge', 'POST', { ...p, amount: 5 }, out)
  const c = await ok('/api/public/campaign/winter', 'GET', null, out)
  assert.equal(c.wall[0].name, 'Anonymous'); assert.ok(!JSON.stringify(c).includes('example.test'))
  one = (await ok('/api/pledges'))[0].id
})
await test('a pledge cannot be over-received', async () => {
  await ok(`/api/pledges/${one}/gifts`, 'POST', { amount: 6000, method: 'cash' })
  await refused(400, `/api/pledges/${one}/gifts`, 'POST', { amount: 6000, method: 'cash' })
  assert.equal((await ok(`/api/pledges/${one}/gifts`, 'POST', { amount: 4000, method: 'bank' })).receipt, 2)
  assert.equal((await ok('/api/pledges'))[0].state, 'received')
})
await test('receipts are voided, never removed', async () => {
  await refused(400, '/api/gifts/2/void', 'POST', {})
  await ok('/api/gifts/2/void', 'POST', { reason: 'bounced' })
  assert.equal((await ok('/api/campaigns'))[0].received, 6000)
  assert.equal((await ok('/api/gifts'))[0].voided, 'bounced')
  const r = await ok('/api/public/receipt/' + (await ok('/api/gifts'))[0].token, 'GET', null, out)
  assert.equal(r.voided, 'bounced')
})
await test('monthly pledges come round', async () => {
  monthly = (await ok('/api/pledges', 'POST', { ...p, monthly: true, anonymous: false })).id
  await ok(`/api/pledges/${monthly}/gifts`, 'POST', { method: 'bank' })
  assert.equal((await ok('/api/pledges')).find((x) => x.id === monthly).next_due, '2027-04-01')
})
await test('closed campaigns take no pledges; staff see no receipts list', async () => {
  const as = { cookie: await h.staff() }
  await refused(403, '/api/gifts', 'GET', null, as)
  await ok('/api/campaigns/c1', 'PATCH', { open: false })
  await refused(409, '/api/public/pledge', 'POST', p, out)
  await ok('/api/campaigns/c1', 'PATCH', { open: true })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('campaigns', {})).isError) })
await h.screens([['Pledges', 'Zed Quiet'], ['Receipts', 'Received'], ['Donors', 'z@example.test'], ['Settings', 'Webhooks'], ['Campaigns', 'Winter meals']], { publicPages: ['/?give=winter'] })
await h.done()
