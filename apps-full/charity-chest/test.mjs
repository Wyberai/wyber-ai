import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let vase, lamp, token, donorToken
const floor = () => ok('/api/shopfloor')
const get = async (fid) => (await floor()).finds.find((f) => f.id === fid)
const hold = (find, status) => { const body = { find, name: 'N', email: 'n@example.test' }; return status ? refused(status, '/api/public/hold', 'POST', body, out) : ok('/api/public/hold', 'POST', body, out) }

await test('donors are remembered with their declaration', async () => {
  await ok('/api/finds', 'POST', { title: 'Vase', section: 'Home', price: 1000, name: 'D', email: 'd@example.test', declaration: true })
  await ok('/api/finds', 'POST', { title: 'Lamp', section: 'Home', price: 2000, name: 'D', email: 'd@example.test' })
  ;[lamp, vase] = (await floor()).finds.map((f) => f.id)
  const d = await ok('/api/donations')
  assert.equal(d.length, 1)
  assert.ok(d[0].declaration)
  donorToken = JSON.stringify(await ok('/api/outbox')).match(/\?donor=([\w-]+)/)[1]
})
await test('holds are exclusive and lapse', async () => {
  await hold(vase)
  await hold(vase, 409)
  time = new Date('2027-03-04T10:00:00')
  assert.equal((await get(vase)).state, 'out')
  token = (await hold(vase)).token
})
await test('takings, extra gifts and what it funds', async () => {
  await refused(409, `/api/finds/${vase}/sell`, 'POST', { paid: 1500 })
  await ok(`/api/finds/${vase}/sell`, 'POST', { paid: 1500, extra: true })
  await refused(409, `/api/finds/${vase}/sell`, 'POST', {})
  const f = await floor()
  assert.deepEqual([f.month.total, f.month.declared, f.month.funds], [1500, 1500, 1])
  assert.equal((await ok('/api/public/donor/' + donorToken, 'GET', null, out)).raised, 1500)
})
await test('old stock is flagged to rotate', async () => {
  time = new Date('2027-04-05T10:00:00')
  assert.equal((await get(lamp)).stale, true)
  await ok(`/api/finds/${lamp}/reprice`, 'POST', { price: 1000 })
  assert.equal((await get(lamp)).stale, false)
  await ok(`/api/finds/${lamp}/retire`, 'POST', {})
  const pub = JSON.stringify(await ok('/api/public/finds', 'GET', null, out))
  assert.ok(!pub.includes('example.test') && !pub.includes('donor_name'))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('takings', {})).content[0].text.includes('example.test')) })
await h.screens([['Donors', 'Declaration'], ['Settings', 'Webhooks'], ['Floor', 'This month']], { publicPages: ['/?finds', '/?hold=' + token, '/?donor=' + donorToken] })
await h.done()
