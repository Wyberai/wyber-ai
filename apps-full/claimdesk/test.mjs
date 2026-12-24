import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build)
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const out = { cookie: '' }
const day = (n) => new Date(Date.now() - n * 864e5).toLocaleDateString('en-CA')
const good = { policy: 'HM-1001', email: 'rita@example.test', incident: 'Leak', happened: day(3) }
let n, token
const post = (what, body, o) => ok(`/api/claims/${n}/${what}`, 'POST', body ?? {}, o)
const no = (status, what, body, o) => refused(status, `/api/claims/${n}/${what}`, 'POST', body ?? {}, o)

await test('cover is checked and details must match', async () => {
  await refused(404, '/api/public/notify', 'POST', { ...good, email: 'x@example.test' }, out)
  await refused(409, '/api/public/notify', 'POST', { ...good, happened: day(400) }, out)
  n = (await ok('/api/public/notify', 'POST', good, out)).number
  await refused(409, '/api/public/notify', 'POST', good, out)
  token = (await ok('/api/claims/' + n)).token
})
await test('documents before assessment', async () => {
  await no(409, 'assess', { reserve: 100000 }, as)
  await no(403, 'assess', { reserve: 100000, waive: true }, as)
  const view = await ok('/api/public/claim/' + token, 'GET', null, out)
  await refused(400, '/api/public/claim/' + token, 'POST', { evidence: view.evidence[0].id, link: 'ftp://x' }, out)
  await ok('/api/public/claim/' + token, 'POST', { evidence: view.evidence[0].id, link: 'https://example.test/a' }, out)
  for (const e of view.evidence.slice(1)) await ok('/api/evidence/' + e.id, 'POST', {}, as)
  await post('assess', { reserve: 100000 }, as)
})
await test('excess, authority limit and approval', async () => {
  assert.equal((await post('recommend', { loss: 525000, reason: 'ok' }, as)).amount, 500000)
  await no(403, 'approve', {}, as)
  await no(409, 'settle', { reference: 'x' })
  await post('approve')
  await post('settle', { reference: 'R1' })
  assert.equal((await ok('/api/claims/' + n)).coverLeft, 2000000)
  await no(409, 'decline', { reason: 'x' })
})
await test('payment is capped by the cover left', async () => {
  n = (await ok('/api/claims', 'POST', { ...good, happened: day(10) })).number
  await post('assess', { reserve: 1, waive: true })
  assert.equal((await post('recommend', { loss: 9000000, reason: 'total' })).amount, 2000000)
})
await test('public page hides the working', async () => { const v = await ok('/api/public/claim/' + token, 'GET', null, out); assert.ok(!('notes' in v) && !('reserve' in v)) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('claim', { number: n })).content[0].text.includes('token')) })
await h.screens([['Policies', 'HM-1002'], ['Exposure', 'Held in reserve'], ['Settings', 'Webhooks'], ['Claims', 'Rita Sandhu']], { publicPages: ['/?notify', '/?claim=' + token] })
await h.done()
