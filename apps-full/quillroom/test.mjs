import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, totals } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const out = { cookie: '' }
let p, token
const body = { title: 'T', client: 'C', email: 'c@example.test', valid: 10, sections: [{ title: 'A', body: 'B' }], items: [{ name: 'Core', qty: 2, price: 500 }, { name: 'Extra', qty: 1, price: 300, optional: true }] }
const get = () => ok('/api/proposals/' + p)
const post = (what, b, o) => ok(`/api/proposals/${p}/${what}`, 'POST', b ?? {}, o)
const no = (status, what, b, o) => refused(status, `/api/proposals/${p}/${what}`, 'POST', b ?? {}, o)

await test('options are not in the total until chosen', async () => {
  assert.deepEqual(totals(body.items), { total: 1000, optional: 300 })
  assert.equal(totals(body.items, [1]).total, 1300)
  await refused(400, '/api/proposals', 'POST', { ...body, items: [body.items[1]] })
})
await test('authors cannot send their own work', async () => {
  p = (await ok('/api/proposals', 'POST', body, as)).id
  token = (await get()).token
  await refused(404, '/api/public/p/' + token, 'GET', null, out)
  await post('submit', {}, as)
  await no(403, 'review', { ok: true }, as)
  await post('review', { ok: false, note: 'Price' })
  assert.equal((await get()).stage, 'draft')
  await post('submit'); await post('review', { ok: true })
  await no(409, 'edit', body)
})
await test('views recorded; acceptance worked out on the server', async () => {
  await ok('/api/public/p/' + token, 'GET', null, out)
  assert.equal((await get()).views, 1)
  await refused(400, '/api/public/p/' + token, 'POST', { name: 'N', options: [0] }, out)
  await ok('/api/public/p/' + token, 'POST', { name: 'N', options: [1], total: 1 }, out)
  assert.equal((await get()).accepted.total, 1300)
  await refused(409, '/api/public/p/' + token, 'POST', { name: 'N' }, out)
})
await test('an offer expires', async () => {
  p = (await ok('/api/proposals', 'POST', body)).id
  await post('submit'); await post('review', { ok: true })
  const t = (await get()).token
  time = new Date('2027-03-20T09:00:00')
  await refused(409, '/api/public/p/' + t, 'POST', { name: 'N', options: [] }, out)
  assert.equal((await ok('/api/proposals')).pipeline.winRate, 50)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('proposals', {})).content[0].text.includes(token)) })
await h.screens([['Library', 'How we work'], ['Settings', 'Webhooks'], ['Proposals', 'Win rate']], { publicPages: ['/?p=' + token] })
await h.done()
