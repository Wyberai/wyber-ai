import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, gapMm } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, J
const out = { cookie: '' }
const act = (b) => ok(`/api/commissions/${J}`, 'POST', b, { cookie: sam })
const no = (b) => refused(409, `/api/commissions/${J}`, 'POST', b)
const see = () => ok('/api/public/piece/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/piece/' + token, 'POST', b, out)
const draw = (bars) => ({ what: 'drawing', width: 100, height: 110, bars, top: 'Arched', price: 90000, note: 'n' })

await test('measure, then draw with safe gaps', async () => {
  assert.ok(gapMm(100, 6) > 100 && gapMm(100, 9) < 100)
  token = (await ok('/api/public/commissions', 'POST', { name: 'Ann', piece: 'Garden gate', address: '1 Lane', idea: 'i', phone: '1', email: 'a@example.test' }, out)).token
  sam = await h.staff()
  J = (await ok('/api/forge')).jobs[0].id
  await no(draw(9))
  await act({ what: 'visit', date: '2027-03-12' })
  await no(draw(6))
  await act(draw(9))
  assert.equal((await see()).galvanise, true)
})
await test('revisions: only the newest can be approved', async () => {
  await say({ what: 'change', comment: 'Taller finials' })
  await refused(409, '/api/public/piece/' + token, 'POST', { what: 'approve', rev: 1 }, out)
  await act(draw(10))
  await refused(409, '/api/public/piece/' + token, 'POST', { what: 'approve', rev: 1 }, out)
  assert.equal((await say({ what: 'approve', rev: 2 })).state, 'approved')
  await no(draw(10))
})
await test('half before iron, galvanised, hung when paid', async () => {
  await no({ what: 'next' })
  await act({ what: 'payment', amount: 45000 })
  await act({ what: 'next' })
  await act({ what: 'next' })
  await refused(400, `/api/commissions/${J}`, 'POST', { what: 'next' })
  await act({ what: 'next', hang: '2027-04-01' })
  await no({ what: 'next' })
  time = new Date('2027-04-01T09:00:00')
  await no({ what: 'next' })
  await no({ what: 'drop' })
  await act({ what: 'payment', amount: 45000 })
  await act({ what: 'next' })
  assert.equal((await see()).state, 'hung')
  token = (await ok('/api/public/commissions', 'POST', { name: 'Zed', piece: 'Pot rack', address: '2', idea: 'i', phone: '1', email: 'z@example.test' }, out)).token
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('forge_workload', {})).content[0].text; assert.ok(t.includes('hung') && !t.includes('Ann')) })
await h.screens([['Admin', 'API keys'], ['Jobs', 'Zed']], { start: '/?admin', publicPages: ['/?piece=' + token] })
await h.done()
