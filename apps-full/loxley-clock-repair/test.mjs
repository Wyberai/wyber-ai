import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, verdict } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, C
const out = { cookie: '' }
const body = (name, service = 'Service and oil') => ({ name, kind: 'Mantel', service, story: 's', phone: '1', email: 'l@example.test' })
const act = (b) => ok(`/api/clocks/${C}`, 'POST', b, { cookie: sam })
const no = (status, b) => refused(status, `/api/clocks/${C}`, 'POST', b)
const see = () => ok('/api/public/clock/' + token, 'GET', null, out)
const say = (answer) => ok('/api/public/clock/' + token, 'POST', { answer }, out)
const toBench = async () => { await act({ what: 'receive', condition: 'fine' }); await act({ what: 'estimate', work: 'w', amount: 9000 }); await say('yes') }

await test('rate per day from the readings', async () => {
  assert.deepEqual(verdict([{ date: '2027-01-01', seconds: 0 }, { date: '2027-01-15', seconds: -280 }]), { days: 14, perDay: -20 })
  token = (await ok('/api/public/clocks', 'POST', body('Ann'), out)).token
})
await test('booked in, estimated and agreed', async () => {
  sam = await h.staff()
  C = (await ok('/api/bench')).clocks[0].id
  await no(409, { what: 'estimate', work: 'w', amount: 9000 })
  await refused(409, '/api/public/clock/' + token, 'POST', { answer: 'yes' }, out)
  await toBench()
  assert.equal((await see()).state, 'bench')
})
await test('a fortnight on test, and it must keep time', async () => {
  await no(409, { what: 'ready' })
  await act({ what: 'test' })
  time = new Date('2027-03-08T09:00:00')
  await act({ what: 'reading', seconds: 900 })
  await no(409, { what: 'ready' })
  time = new Date('2027-03-15T09:00:00')
  await act({ what: 'reading', seconds: 1800 })
  await no(409, { what: 'ready' })
  await act({ what: 'regulate' }); await act({ what: 'test' })
  time = new Date('2027-03-29T09:00:00')
  await act({ what: 'reading', seconds: 70 })
  await act({ what: 'ready' })
  assert.equal((await see()).verdict.perDay, 5)
})
await test('paid before it leaves, then guaranteed', async () => {
  await no(409, { what: 'collected' })
  await ok(`/api/clocks/${C}/paid`, 'POST', {}, { cookie: sam })
  await act({ what: 'collected' })
  assert.equal((await see()).guarantee, '2028-03-28')
})
await test('no thanks goes back; dial work skips the test', async () => {
  token = (await ok('/api/public/clocks', 'POST', body('Bea'), out)).token
  C = (await ok('/api/bench')).clocks.find((c) => c.name === 'Bea').id
  await act({ what: 'receive', condition: 'c' }); await act({ what: 'estimate', work: 'w', amount: 9000 }); await say('no')
  await act({ what: 'collected' })
  assert.equal((await see()).state, 'declined')
  token = (await ok('/api/public/clocks', 'POST', body('Cy', 'Dial cleaning'), out)).token
  C = (await ok('/api/bench')).clocks.find((c) => c.name === 'Cy').id
  await toBench(); await no(409, { what: 'test' }); await act({ what: 'ready' })
  token = (await ok('/api/public/clocks', 'POST', body('Zed'), out)).token
  C = (await ok('/api/bench')).clocks.find((c) => c.name === 'Zed').id
  await toBench(); await act({ what: 'test' })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('bench_status', {})).content[0].text; assert.ok(t.includes('testing') && !t.includes('Zed')) })
await h.screens([['Test bench', 'LX-'], ['Admin', 'API keys'], ['Clocks', 'Zed']], { start: '/?admin', publicPages: ['/?clock=' + token] })
await h.done()
