import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, addMonths } from './app.mjs'

let clock = new Date('2027-01-31T10:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
const at = (d) => { clock = new Date(d + 'T10:00:00') }
let n, code
const get = () => ok('/api/members/' + n)
const post = (what, body) => ok(`/api/members/${n}/${what}`, 'POST', body ?? {})

await test('month ends', () => { assert.equal(addMonths('2027-01-31', 1), '2027-02-28'); assert.equal(addMonths('2027-12-15', 12), '2028-12-15') })
await test('unpaid members cannot come in', async () => {
  n = (await ok('/api/members', 'POST', { name: 'A', email: 'a@example.test', planId: 'p2' })).number
  code = (await get()).code
  assert.equal((await ok('/api/checkin', 'POST', { code })).allowed, true)
  at('2027-03-01')
  assert.equal((await ok('/api/checkin', 'POST', { code })).allowed, false)
})
await test('renewing early or in grace loses no days', async () => {
  const first = (await post('pay', { method: 'card' })).until
  assert.equal(first, '2027-05-31')
  at('2027-06-05')
  assert.equal((await get()).state, 'lapsing')
  assert.equal((await post('pay', { method: 'cash' })).until, '2027-08-31')
  at('2027-10-01')
  assert.equal((await get()).state, 'lapsed')
  assert.equal((await post('pay', { method: 'cash' })).until, '2027-12-31')
})
await test('freezing adds the days back', async () => {
  await post('freeze', { on: true })
  await refused(409, `/api/members/${n}/pay`, 'POST', { method: 'card' })
  assert.equal((await ok('/api/checkin', 'POST', { code })).allowed, false)
  at('2027-10-11')
  await post('freeze', { on: false })
  assert.equal((await get()).until, '2028-01-10')
})
await test('reminders go once per renewal date', async () => {
  at('2028-01-05')
  assert.equal((await ok('/api/reminders', 'POST', {})).count, 1)
  assert.equal((await ok('/api/reminders', 'POST', {})).count, 0)
})
let token
await test('public join and card', async () => {
  await ok('/api/public/join', 'POST', { name: 'B', email: 'b@example.test', planId: 'p1', trial: true }, { cookie: '' })
  await refused(409, '/api/public/join', 'POST', { name: 'B', email: 'b@example.test', planId: 'p1' }, { cookie: '' })
  token = (await ok('/api/members/' + 2)).token
  assert.equal((await ok('/api/public/card/' + token, 'GET', null, { cookie: '' })).state, 'trial')
})
await test('staff take money but see no report', async () => { const as = { cookie: await h.staff() }; await refused(403, '/api/report', 'GET', null, as); await refused(403, `/api/members/${n}/cancel`, 'POST', {}, as) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('members', {})).content[0].text.includes(code)) })
clock = new Date()
await h.screens([['Members', 'Join page'], ['Health', 'Worth a month'], ['Settings', 'Webhooks'], ['Door', 'Scan or type']], { publicPages: ['/?join', '/?card=' + token] })
await h.done()
