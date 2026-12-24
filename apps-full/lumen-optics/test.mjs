import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, recallDate } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, P
const out = { cookie: '' }
const body = (extra) => ({ kind: 'Eye test', date: '2027-03-12', time: '09:00', name: 'N', born: '1990-05-05', phone: '1', email: 'n@example.test', ...extra })
const mine = () => ok('/api/public/patient/' + token, 'GET', null, out)
const desk = () => ok('/api/practice')
const rx = { rsph: -2.1, rcyl: 0, lsph: 1, lcyl: -0.5, laxis: 80, pd: 62 }

await test('one person per time, and no page given away', async () => {
  token = (await ok('/api/public/visits', 'POST', body(), out)).token
  await refused(409, '/api/public/visits', 'POST', body({ email: 'o@example.test' }), out)
  const again = await ok('/api/public/visits', 'POST', body({ time: '09:45' }), out)
  assert.deepEqual(again, { sent: true })
  await refused(409, '/api/public/visits', 'POST', body({ date: '2027-03-14', time: '10:30' }), out)
})
await test('recall depends on age', async () => {
  assert.equal(recallDate('1990-05-05', '2027-03-10'), '2029-03-10')
  assert.equal(recallDate('2015-05-05', '2027-03-10'), '2028-03-10')
  assert.equal(recallDate('1950-05-05', '2028-02-29'), '2029-02-28')
})
await test('prescription then glasses', async () => {
  sam = await h.staff()
  P = (await desk()).patients[0].id
  await refused(409, `/api/patients/${P}/order`, 'POST', { frame: 'f', lens: 'l', price: 1 })
  await refused(400, `/api/patients/${P}/prescription`, 'POST', { ...rx, rsph: 99 })
  await ok(`/api/patients/${P}/prescription`, 'POST', rx, { cookie: sam })
  await ok(`/api/patients/${P}/order`, 'POST', { frame: 'Round', lens: 'Single', price: 12000 }, { cookie: sam })
  const o = (await desk()).orders[0].id
  for (let i = 0; i < 3; i++) await ok(`/api/orders/${o}`, 'POST', {}, { cookie: sam })
  await refused(409, `/api/orders/${o}`, 'POST', {})
  const v = await mine()
  assert.deepEqual([v.prescription.rsph, v.orders[0].state, v.recall], [-2, 'collected', '2029-03-10'])
})
await test('recalls when due', async () => {
  assert.equal((await desk()).due.length, 0)
  assert.equal((await ok('/api/recalls', 'POST', {})).sent, 0)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('free_eye_tests', { date: '2027-03-12' })).content[0].text; assert.ok(t.includes('10:30') && !t.includes('09:00')) })
await h.screens([['Patients', 'born 1990'], ['Lab', 'Recalls due'], ['Admin', 'API keys'], ['Diary', 'Diary']], { start: '/?admin', publicPages: ['/?me=' + token] })
await h.done()
