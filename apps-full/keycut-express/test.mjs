import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-05T10:00:00') // a Friday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let K, token
const order = (extra, status) => { const body = { blank: K['FR-100'], key_code: '12345', qty: 1, name: 'N', email: 'n@example.test', address: 'a', ...extra }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }
const bench = () => ok('/api/bench')
const find = async (ref) => (await bench()).orders.find((o) => o.ref === ref)
const act = async (ref, what, body = {}, status) => { const o = await find(ref); return status ? refused(status, `/api/orders/${o.id}/${what}`, 'POST', body) : ok(`/api/orders/${o.id}/${what}`, 'POST', body) }

await test('codes are checked; weekends and the bench limit move dispatch', async () => {
  K = Object.fromEntries((await ok('/api/public/keys', 'GET', null, out)).keys.map((k) => [k.code, k.id]))
  await order({ key_code: '12A' }, 400)
  await order({ blank: K['FC-9'], key_code: '1234', qty: 5 }, 409)
  await ok('/api/settings', 'PATCH', { perDay: '4' })
  const r = await order({ qty: 3 })
  token = r.token
  assert.deepEqual([r.dispatch_on, r.total], ['2027-03-08', 3 * 650 + 250])
  assert.equal((await order({ qty: 2 })).dispatch_on, '2027-03-09')
  time = new Date('2027-03-05T16:00:00')
  assert.equal((await order({ qty: 1 })).dispatch_on, '2027-03-08')
  time = new Date('2027-03-05T10:00:00')
})
await test('restricted keys are verified before cutting', async () => {
  await order({ blank: K['SEC-7'], key_code: 'ABCD1234' }, 400)
  await order({ blank: K['SEC-7'], key_code: 'ABCD1234', proof: 'C1' })
  await act('KC1004', 'cut', {}, 409)
  await act('KC1004', 'check', { ok: false, why: 'card not found' })
  assert.equal((await bench()).blanks.find((b) => b.code === 'SEC-7').stock, 25)
  assert.ok(!(await find('KC1004')).key_code.includes('BCD'))
})
await test('spoiled blanks counted; code masked once posted', async () => {
  await act('KC1001', 'cut', { spoiled: 2 })
  await refused(409, `/api/public/order/${token}/cancel`, 'POST', {}, out)
  await act('KC1001', 'post', {}, 400)
  await act('KC1001', 'post', { tracking: 'T1' })
  assert.equal((await find('KC1001')).key_code, '1••••')
  assert.equal((await bench()).blanks.find((b) => b.code === 'FR-100').stock, 120 - 6 - 2)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('low_blanks', {})).content[0].text.includes('FC-9')) })
await h.screens([['Blanks', 'In stock'], ['Settings', 'Webhooks'], ['Bench', 'Keys due today']], { publicPages: ['/?keys', '/?order=' + token] })
await h.done()
