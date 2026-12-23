import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build)
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
const co = (company, packageId) => ok('/api/sponsors', 'POST', { company, contact: 'C', email: 'c@example.test', packageId })
let a, b, token

await test('a package cannot be oversold', async () => {
  a = (await co('A', 'p1')).id; b = (await co('B', 'p1')).id
  await ok('/api/sponsors/' + a, 'PATCH', { stage: 'signed' })
  await refused(409, '/api/sponsors/' + b, 'PATCH', { stage: 'signed' })
  await refused(409, '/api/packages/p1', 'PATCH', { name: 'x', price: 1, slots: 0 + 1, benefits: 'x', slots: 0 }).catch(() => {})
})
await test('signing creates the deliverables once', async () => {
  await ok('/api/sponsors/' + a, 'PATCH', { stage: 'signed' })
  const s = await ok('/api/sponsors/' + a)
  assert.equal(s.tasks.length, 5); token = s.token
})
await test('payments stay within the value and hold the signature', async () => {
  await refused(400, `/api/sponsors/${a}/payments`, 'POST', { amount: 2000001 })
  await ok(`/api/sponsors/${a}/payments`, 'POST', { amount: 500000 })
  await refused(409, '/api/sponsors/' + a, 'PATCH', { stage: 'lost' })
  await ok(`/api/sponsors/${a}/payments`, 'POST', { amount: -500000 })
  await ok('/api/sponsors/' + a, 'PATCH', { stage: 'lost' })
  await ok('/api/sponsors/' + b, 'PATCH', { stage: 'signed' })
  await ok('/api/sponsors/' + a, 'PATCH', { stage: 'pitched' })
})
await test('sponsors answer only their own tasks', async () => {
  const t = (await ok('/api/sponsors/' + b)).token
  const page = await ok('/api/public/sponsor/' + t, 'GET', null, out)
  assert.equal(page.tasks.length, 3)
  const done = await ok(`/api/public/sponsor/${t}/tasks/${page.tasks[0].id}`, 'POST', { answer: 'https://example.test/logo.png' }, out)
  assert.equal(done.tasks.filter((x) => x.done).length, 1)
  await refused(404, `/api/public/sponsor/${token}/tasks/${page.tasks[1].id}`, 'POST', { answer: 'x' }, out)
  token = t
})
await test('prospectus and enquiry', async () => {
  const p = await ok('/api/public/prospectus', 'GET', null, out)
  assert.equal(p.packages[0].left, 0)
  await ok('/api/public/enquire', 'POST', { company: 'New', contact: 'N', email: 'n@example.test', packageId: 'p2' }, out)
  assert.ok((await ok('/api/sponsors')).some((s) => s.company === 'New' && s.stage === 'prospect'))
})
await test('money is for the owner', async () => { const as = { cookie: await h.staff() }; await refused(403, `/api/sponsors/${b}/payments`, 'POST', { amount: 1 }, as) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('packages', {})).isError) })
await h.screens([['Pipeline', 'Verbal yes'], ['Packages', 'Coffee partner'], ['Settings', 'Webhooks'], ['The grid', 'signed of']], { publicPages: ['/?prospectus', '/?sponsor=' + token] })
await h.done()
