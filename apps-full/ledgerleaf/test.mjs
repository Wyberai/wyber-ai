import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T12:00:00') })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const base = { categoryId: 'meals', date: '2027-03-02', merchant: 'Cafe', amount: 9000 }
let n, mine

await test('claims are checked', async () => {
  await refused(400, '/api/claims', 'POST', { ...base, date: '2027-04-01' }, as)
  await refused(400, '/api/claims', 'POST', { ...base, amount: 1.5 }, as)
  await refused(400, '/api/claims', 'POST', { ...base, receipt: 'data:text/html;base64,AAAA' }, as)
  n = (await ok('/api/claims', 'POST', base, as)).number
})
await test('mileage is worked out from the rate', async () => {
  const m = await ok('/api/claims', 'POST', { categoryId: 'mileage', date: '2027-03-02', merchant: 'Visit', distance: 10, amount: 999999 }, as)
  assert.equal((await ok('/api/claims', 'GET', null, as)).find((c) => c.number === m.number).amount, 670)
})
await test('rules are flagged and need a reason to override', async () => {
  const c = (await ok('/api/claims')).find((x) => x.number === n)
  assert.deepEqual(c.flags, ['over limit', 'no receipt'])
  await refused(403, `/api/claims/${n}/decide`, 'POST', { approve: true }, as)
  await refused(400, `/api/claims/${n}/decide`, 'POST', { approve: true })
  await ok(`/api/claims/${n}/decide`, 'POST', { approve: true, reason: 'Team dinner' })
  await refused(409, `/api/claims/${n}/decide`, 'POST', { approve: false, reason: 'x' })
})
await test('nobody approves their own claim; duplicates show', async () => {
  mine = (await ok('/api/claims', 'POST', base)).number
  await refused(403, `/api/claims/${mine}/decide`, 'POST', { approve: true, reason: 'x' })
  await ok('/api/claims', 'POST', base)
  assert.ok((await ok('/api/claims')).find((c) => c.number === mine).flags.includes('possible duplicate'))
})
await test('staff see only their own', async () => {
  assert.equal((await ok('/api/claims', 'GET', null, as)).length, 2)
  await refused(404, `/api/claims/${mine}/receipt`, 'GET', null, as)
  await refused(403, '/api/report', 'GET', null, as)
  await refused(409, '/api/claims/' + n, 'DELETE', null, as)
})
await test('a payment run pays each approved claim once', async () => {
  const r = await ok('/api/payruns', 'POST', {})
  assert.equal(r.total, 9000)
  await refused(409, '/api/payruns', 'POST', {})
  const report = await ok('/api/report?month=2027-03')
  assert.equal(report.categories.find((c) => c.id === 'meals').spent, 9000)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('claims_waiting', {})).isError) })
await h.screens([['Payment runs', 'Bank file'], ['Budgets', 'Spent this month'], ['Settings', 'Webhooks'], ['Claims', 'To approve']])
await h.done()
