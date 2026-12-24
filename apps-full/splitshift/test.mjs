import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, split } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T23:00:00') })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const out = { cookie: '' }
let p, staff, tok
const get = async () => (await ok('/api/pools')).pools.find((x) => x.id === p)
const respond = (who, body) => ok('/api/public/me/' + tok[who], 'POST', { pool: p, ...body }, out)

await test('the split gives out every cent', async () => {
  assert.deepEqual(split(100, [1, 1, 1]), [34, 33, 33])
  assert.equal(split(100001, [7, 11, 13, 17]).reduce((a, b) => a + b), 100001)
  assert.deepEqual(split(100, []), [])
})
await test('hours and role points decide shares', async () => {
  await ok('/api/team', 'POST', { name: 'Ann', role: 'Server' })
  await ok('/api/team', 'POST', { name: 'Bo', role: 'Runner' })
  const t = (await ok('/api/team')).staff
  staff = t.map((s) => s.id); tok = t.map((s) => s.token)
  p = (await ok('/api/pools', 'POST', { date: '2027-03-01', label: 'Dinner' }, as)).id
  await refused(409, '/api/pools', 'POST', { date: '2027-03-01', label: 'Dinner' }, as)
  for (const id of staff) await ok(`/api/pools/${p}/hours`, 'POST', { staffId: id, hours: 5 }, as)
  await ok(`/api/pools/${p}/count`, 'POST', { cash: 6000, card: 10000 }, as)
  assert.deepEqual((await get()).shares.map((s) => s.amount), [10000, 6000])
})
await test('a change clears agreement', async () => {
  await respond(0, { agree: true })
  await ok(`/api/pools/${p}/hours`, 'POST', { staffId: staff[1], hours: 6 }, as)
  assert.equal((await get()).shares[0].agreed, null)
})
await test('a query blocks agreement; paying early needs a reason', async () => {
  await respond(0, { agree: true })
  await respond(1, { agree: false, query: 'I did 7' })
  await refused(403, `/api/pools/${p}/pay`, 'POST', {}, as)
  await refused(409, `/api/pools/${p}/pay`, 'POST', {})
  await respond(1, { agree: true })
  assert.equal((await get()).stage, 'agreed')
  await ok(`/api/pools/${p}/pay`, 'POST', {})
  await refused(409, `/api/pools/${p}/count`, 'POST', { cash: 1, card: 1 }, as)
  await refused(409, '/api/public/me/' + tok[0], 'POST', { pool: p, agree: false, query: 'x' }, out)
  assert.equal((await ok('/api/totals')).reduce((n, x) => n + x.amount, 0), 16000)
})
await test('each sees only their own share', async () => { const m = await ok('/api/public/me/' + tok[0], 'GET', null, out); assert.ok(!JSON.stringify(m).includes('Bo')) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('pools', {})).isError) })
await h.screens([['Team', 'Their page'], ['Totals', 'Ann'], ['Settings', 'Webhooks'], ['Pools', 'Dinner']], { publicPages: ['/?me=' + tok[0]] })
await h.done()
