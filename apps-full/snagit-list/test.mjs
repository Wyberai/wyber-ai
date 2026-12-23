import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let S, T, token, A
const walk = () => ok('/api/walk')
const snag = async () => (await walk()).snags.find((s) => s.id === A)
const out = { cookie: '' }

await test('numbered per site, urgent first', async () => {
  await ok('/api/sites', 'POST', { name: 'Plot 4' })
  await ok('/api/trades', 'POST', { name: 'Joiner', contact: 'j@example.test' })
  const d = await walk()
  S = d.sites[0].id; T = d.trades[0].id; token = d.trades[0].token
  assert.equal((await ok('/api/snags', 'POST', { site: S, room: 'Hall', what: 'Door' })).ref, 1)
  assert.equal((await ok('/api/snags', 'POST', { site: S, room: 'Bath', what: 'Leak', urgent: true })).ref, 2)
  A = (await walk()).snags[0].id
  assert.equal((await snag()).ref, 2)
})
await test('assigned, fixed, sent back, passed', async () => {
  await refused(409, `/api/snags/${A}/fixed`, 'POST', {})
  await ok(`/api/snags/${A}/assign`, 'POST', { trade: T, due: '2027-03-12' })
  const list = await ok('/api/public/trade/' + token, 'GET', null, out)
  assert.equal(list.snags.length, 1)
  time = new Date('2027-03-13T09:00:00')
  assert.equal((await snag()).late, true)
  await ok(`/api/public/trade/${token}/fixed`, 'POST', { snag: A, note: 'New seal' }, out)
  await refused(400, `/api/snags/${A}/check`, 'POST', { pass: false })
  await ok(`/api/snags/${A}/check`, 'POST', { pass: false, why: 'Still drips' })
  assert.equal((await snag()).stage, 'assigned')
  await ok(`/api/snags/${A}/fixed`, 'POST', {})
  await ok(`/api/snags/${A}/check`, 'POST', { pass: true })
  assert.equal((await snag()).stage, 'closed')
  await refused(409, `/api/snags/${A}/assign`, 'POST', { trade: T })
})
await test('a trade only touches their own', async () => { const other = (await walk()).snags.find((s) => s.ref === 1).id; await refused(404, `/api/public/trade/${token}/fixed`, 'POST', { snag: other }, out) })
await test('handover report', async () => { assert.equal((await ok('/api/export/' + S)).rows.length, 3) })
await test('MCP', async () => { const mcp = await h.mcp(); await mcp('log_snag', { site: 'plot 4', room: 'Loft', what: 'No insulation' }); assert.ok((await mcp('open_snags', {})).content[0].text.includes('Loft')) })
await h.screens([['List', 'Loft'], ['Setup', 'Handover report'], ['Me⚙', 'home screen'], ['Log', 'Log a fault']], { publicPages: ['/?trade=' + token] })
await h.done()
