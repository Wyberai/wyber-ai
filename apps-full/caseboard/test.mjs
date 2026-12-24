import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build)
const { test, ok, refused } = h
await h.owner()
const matter = { title: 'Lease claim', client: 'Acme Ltd', other: 'Borden Group', area: 'Property' }
let n

await test('a conflict must be cleared in writing', async () => {
  n = (await ok('/api/matters', 'POST', matter)).number
  await refused(409, '/api/matters', 'POST', { ...matter, client: 'Borden Group', other: 'Someone' })
  await refused(409, '/api/matters', 'POST', { ...matter, client: 'New Co', other: 'acme' })
  await ok('/api/matters', 'POST', { ...matter, client: 'Borden Group', other: 'X', conflictNote: 'Consent given' })
})
await test('time rounds up to six minutes and is billed once', async () => {
  await ok('/api/settings', 'PATCH', { rate: '20000' })
  await ok(`/api/matters/${n}/time`, 'POST', { minutes: 7, note: 'Call' })
  const m = await ok('/api/matters/' + n)
  assert.equal(m.time[0].minutes, 12)
  assert.equal((await ok(`/api/matters/${n}/bill`, 'POST', {})).total, Math.round(12 / 60 * m.rate))
  await refused(409, `/api/matters/${n}/bill`, 'POST', {})
  await refused(409, '/api/time/' + m.time[0].id, 'DELETE')
})
await test('cannot close with work outstanding', async () => {
  await ok(`/api/matters/${n}/deadlines`, 'POST', { title: 'Defence', date: '2020-01-01', kind: 'court' })
  assert.equal((await ok('/api/deadlines'))[0].overdue, true)
  await refused(409, '/api/matters/' + n, 'PATCH', { stage: 'closed' })
  await ok(`/api/deadlines/${(await ok('/api/deadlines'))[0].id}/done`, 'POST', {})
  await ok('/api/matters/' + n, 'PATCH', { stage: 'closed' })
  await refused(409, `/api/matters/${n}/time`, 'POST', { minutes: 6, note: 'x' })
})
await test('billing is for the owner', async () => {
  const as = { cookie: await h.staff() }
  await ok('/api/matters', 'GET', null, as)
  await refused(403, '/api/report', 'GET', null, as)
  await refused(401, '/api/matters', 'GET', null, { cookie: '' })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('check_conflict', { client: 'Acme Ltd' })).isError) })
await h.screens([['Deadlines', 'next 30 days'], ['Billing', 'Unbilled'], ['Settings', 'Webhooks'], ['Matters', 'Lease claim']])
await h.done()
