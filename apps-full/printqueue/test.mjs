import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
const base = { customer: 'C', email: 'c@example.test', title: 'Cards', stockId: 's1', qty: 1000, perSheet: 10, due: '2027-03-10' }
let n, token
const post = (what, body) => ok(`/api/jobs/${n}/${what}`, 'POST', body ?? {})
const no = (status, what, body) => refused(status, `/api/jobs/${n}/${what}`, 'POST', body ?? {})

await test('price from sheets, setup and markup', async () => {
  const r = await ok('/api/jobs', 'POST', base); n = r.number
  assert.equal(r.sheets, 105); assert.equal(r.price, Math.round((3500 + 105 * 18) * 1.6))
  token = (await ok('/api/jobs/' + n)).token
})
await test('no plates without the current proof approved', async () => {
  await no(409, 'advance')
  await no(400, 'proof', { link: 'javascript:1' })
  await post('proof', { link: 'https://example.test/v1' })
  await post('proof', { link: 'https://example.test/v2' })
  await refused(409, '/api/public/proof/' + token, 'POST', { approve: true, proof: 1 }, out)
  await ok('/api/public/proof/' + token, 'POST', { approve: true, proof: 2 }, out)
  await no(409, 'advance')
})
await test('press capacity and due date', async () => {
  const big = (await ok('/api/jobs', 'POST', { ...base, qty: 110000, due: '2027-03-10' })).number
  await ok(`/api/jobs/${big}/schedule`, 'POST', { date: '2027-03-02' })
  const second = (await ok('/api/jobs', 'POST', { ...base, qty: 110000 })).number
  await refused(409, `/api/jobs/${second}/schedule`, 'POST', { date: '2027-03-02' })
  await no(409, 'schedule', { date: '2027-03-12' })
  await post('schedule', { date: '2027-03-03' })
})
await test('plating takes the paper; reprints', async () => {
  await post('advance')
  assert.equal((await ok('/api/stocks')).find((s) => s.id === 's1').sheets, 8000 - 105)
  await no(409, 'cancel')
  await post('advance'); await post('advance'); await post('advance')
  const as = { cookie: await h.staff() }
  await refused(403, `/api/jobs/${n}/reprint`, 'POST', { due: '2027-03-15', ourFault: true }, as)
  assert.equal((await ok('/api/jobs/' + (await post('reprint', { due: '2027-03-15', ourFault: true })).number)).price, 0)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('print_jobs', {})).content[0].text.includes('"token"')) })
await h.screens([['Press', 'Press schedule'], ['Paper', 'silk card'], ['Settings', 'Webhooks'], ['Shop floor', 'Cards']], { publicPages: ['/?proof=' + token] })
await h.done()
