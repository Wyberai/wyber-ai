import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let S, sam, token, J
const out = { cookie: '' }
const body = (i, extra) => ({ service: S.services[i].id, date: '2027-03-11', bike: 'Blue one', kind: 'Road', name: 'N', phone: '1', email: 'n@example.test', ...extra })
const mine = () => ok('/api/public/job/' + token, 'GET', null, out)
const bench = () => ok('/api/bench')
const act = (b, cookie) => ok(`/api/jobs/${J}`, 'POST', b, cookie ? { cookie } : {})
const no = (b) => refused(409, `/api/jobs/${J}`, 'POST', b)

await test('a day holds two stands of work', async () => {
  S = await ok('/api/public/shop', 'GET', null, out)
  token = (await ok('/api/public/jobs', 'POST', body(2), out)).token
  for (let i = 0; i < 5; i++) await ok('/api/public/jobs', 'POST', body(1), out)
  await ok('/api/public/jobs', 'POST', body(5), out)
  await refused(409, '/api/public/jobs', 'POST', body(1), out)
  assert.ok(!(await ok('/api/public/shop', 'GET', null, out)).services[1].days.includes('2027-03-11'))
  await refused(409, '/api/public/jobs', 'POST', body(4, { date: '2027-03-15' }), out)
})
await test('nothing extra without a yes', async () => {
  sam = await h.staff()
  J = (await bench()).jobs[0].id
  await no({ what: 'in' })
  time = new Date('2027-03-11T09:00:00')
  await act({ what: 'in' }, sam)
  await act({ what: 'extra', work: 'New pads', price: 1800 }, sam)
  await act({ what: 'extra', work: 'New cable', price: 900 }, sam)
  await no({ what: 'ready' })
  const [pads, cable] = (await mine()).extras
  await ok('/api/public/job/' + token, 'POST', { what: 'yes', extra: pads.id }, out)
  await refused(409, '/api/public/job/' + token, 'POST', { what: 'no', extra: pads.id }, out)
  await ok('/api/public/job/' + token, 'POST', { what: 'no', extra: cable.id }, out)
  assert.equal((await mine()).total, 4300)
  await act({ what: 'ready' }, sam)
  await act({ what: 'collected' }, sam)
  assert.equal((await bench()).taken, 4300)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('workshop_load', {})).content[0].text; assert.ok(t.includes('900') && !t.includes('@')) })
await h.screens([['Prices', 'Puncture'], ['Admin', 'API keys'], ['Bench', 'Blue one']], { start: '/?admin', publicPages: ['/?bike=' + token] })
await h.done()
