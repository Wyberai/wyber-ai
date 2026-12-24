import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, monthAfter } from './app.mjs'

let time = new Date('2027-01-31T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, S, L, pin, key
const out = { cookie: '' }
const body = (size, name, extra) => ({ size: S.sizes[size].id, start: '2027-01-31', name, signature: name, agree: true, phone: '1', email: 'a@example.test', ...extra })
const office = () => ok('/api/office')
const act = (what) => ok(`/api/lets/${L}`, 'POST', { what }, { cookie: sam })
const no = (what) => refused(409, `/api/lets/${L}`, 'POST', { what })
const mine = () => ok('/api/public/unit/' + token, 'GET', null, out)
const gate = async (p) => (await ok('/api/public/gate', 'POST', { key, pin: p }, out)).open

await test('month ends stay month ends', async () => {
  assert.deepEqual([monthAfter('2027-01-31', 1), monthAfter('2027-01-31', 2), monthAfter('2027-12-15', 1)], ['2027-02-28', '2027-03-31', '2028-01-15'])
})
await test('sign properly, then no code until paid', async () => {
  S = await ok('/api/public/store', 'GET', null, out)
  await refused(400, '/api/public/reserve', 'POST', body(3, 'Ann', { signature: 'Bob' }), out)
  token = (await ok('/api/public/reserve', 'POST', body(3, 'Ann'), out)).token
  for (let i = 0; i < 2; i++) await ok('/api/public/reserve', 'POST', body(3, 'C' + i), out)
  await refused(409, '/api/public/reserve', 'POST', body(3, 'Zed'), out)
  assert.equal((await mine()).pin, null)
})
await test('gate opens with the code, in hours', async () => {
  sam = await h.staff()
  L = (await office()).lets.find((l) => l.name === 'Ann').id
  await act('movein')
  pin = (await mine()).pin
  key = (await office()).gatekey
  assert.match(pin, /^\d{6}$/)
  assert.equal(await gate(pin), true)
  assert.equal(await gate('000000'), false)
  await refused(403, '/api/public/gate', 'POST', { key: 'x', pin }, out)
  time = new Date('2027-02-01T03:00:00')
  assert.equal(await gate(pin), false)
})
await test('two weeks overdue locks the gate, paying opens it', async () => {
  time = new Date('2027-03-15T09:00:00')
  assert.equal(await gate(pin), false)
  const v = await mine()
  assert.deepEqual([v.locked, v.pin, v.bills.length], [true, null, 2])
  await no('moveout')
  await act('paid')
  assert.equal(await gate(pin), true)
  await act('moveout')
  assert.equal(await gate(pin), false)
  await ok('/api/public/reserve', 'POST', body(3, 'Zed', { start: '2027-03-15' }), out)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('free_units', {})).content[0].text; assert.ok(t.includes('Two rooms') && !t.includes('@')) })
await h.screens([['Units', 'A1'], ['Gate', 'Keypad key'], ['Admin', 'API keys'], ['Lets', 'Zed']], { start: '/?admin', publicPages: ['/?unit=' + token] })
await h.done()
