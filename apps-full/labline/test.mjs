import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const out = { cookie: '' }
let n, t, seal
const get = () => ok('/api/samples/' + n)

await test('booking in sets the due date from the slowest test', async () => {
  await refused(400, '/api/samples', 'POST', { client: 'C', email: 'c@example.test', description: 'd', location: 'F', methods: [] })
  const r = await ok('/api/samples', 'POST', { client: 'C', email: 'c@example.test', description: 'd', location: 'F1', methods: ['PH', 'NO3'] })
  assert.equal(r.ref, 'S27-00001'); n = r.number
  assert.equal((await get()).due, '2027-03-04')
  t = (await get()).items.map((x) => x.id)
})
await test('results are judged against limits and need a second person', async () => {
  await refused(400, `/api/tests/${t[0]}/result`, 'POST', { result: '' })
  await ok(`/api/tests/${t[0]}/result`, 'POST', { result: 7 }, as)
  await ok(`/api/tests/${t[1]}/result`, 'POST', { result: 60 }, as)
  assert.deepEqual((await get()).items.map((x) => x.verdict), ['pass', 'fail'])
  await refused(403, `/api/tests/${t[0]}/check`, 'POST', {}, as)
  await ok(`/api/tests/${t[0]}/check`, 'POST', {})
  await refused(409, `/api/samples/${n}/issue`, 'POST', {})
})
await test('a changed result needs a reason and a fresh check', async () => {
  await refused(400, `/api/tests/${t[0]}/result`, 'POST', { result: 8 }, as)
  await ok(`/api/tests/${t[0]}/result`, 'POST', { result: 8, note: 'Recalibrated' }, as)
  assert.equal((await get()).items[0].reviewer, null)
  assert.ok((await get()).custody.some((c) => c.what.includes('from 7 to 8')))
  for (const x of t) await ok(`/api/tests/${x}/check`, 'POST', {})
})
await test('the certificate is sealed and frozen', async () => {
  await refused(403, `/api/samples/${n}/issue`, 'POST', {}, as)
  await ok(`/api/samples/${n}/issue`, 'POST', {})
  seal = (await get()).seal
  const c = await ok('/api/public/certificate/' + seal, 'GET', null, out)
  assert.equal(c.intact, true); assert.equal(c.tests.length, 2)
  await refused(409, `/api/tests/${t[0]}/result`, 'POST', { result: 7, note: 'x' }, as)
  await refused(404, '/api/public/certificate/nope', 'GET', null, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); const x = (await mcp('sample', { number: n })).content[0].text; assert.ok(!x.includes(seal) && !x.includes('c@example.test')) })
await h.screens([['Tests', 'Add test'], ['Settings', 'Webhooks'], ['Bench', 'S27-00001']], { publicPages: ['/?certificate=' + seal] })
await h.done()
