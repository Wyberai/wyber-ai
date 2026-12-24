import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, benchesFor } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, S, code
const out = { cookie: '' }
const body = (name, cooks, extra) => ({ session: S, name, cooks, email: 'k@example.test', ...extra })
const book = (name, cooks, extra) => ok('/api/public/seats', 'POST', body(name, cooks, extra), out)
const see = () => ok('/api/public/bench/' + token, 'GET', null, out)
const kitchen = () => ok('/api/kitchen')
const add = async (lesson, date, time_ = '18:30') => { await ok('/api/sessions', 'POST', { lesson, date, time: time_ }, { cookie: sam }); return (await kitchen()).sessions.find((s) => s.date === date && s.time === time_).id }

await test('pairs share a bench only in family cooking', async () => { assert.deepEqual([benchesFor('Family cooking', 5), benchesFor('Knife skills', 5), benchesFor('Private dinner lesson', 2)], [3, 5, 10]) })
await test('ten benches, no more', async () => {
  sam = await h.staff()
  S = await add('Fresh pasta night', '2027-03-20')
  await refused(409, '/api/sessions', 'POST', { lesson: 'Knife skills', date: '2027-03-20', time: '18:30' })
  await book('a', 8)
  await refused(409, '/api/public/seats', 'POST', body('x', 3), out)
  token = (await book('b', 2)).token
  await refused(409, '/api/public/seats', 'POST', body('x', 1), out)
  assert.equal((await kitchen()).sessions[0].shopping[0].quantity, 2000)
})
await test('voucher pays part, and comes back if cancelled', async () => {
  await ok(`/api/public/bench/${token}/cancel`, 'POST', {}, out)
  code = (await ok('/api/vouchers', 'POST', { amount: 8000 }, { cookie: sam })).code
  token = (await book('c', 2, { voucher: code.toLowerCase() })).token
  assert.deepEqual([(await see()).voucher, (await see()).due], [8000, 3600])
  await refused(409, '/api/public/seats', 'POST', body('x', 1, { voucher: code }), out)
  await ok(`/api/public/bench/${token}/cancel`, 'POST', {}, out)
  const left = (await kitchen()).vouchers
  assert.deepEqual([left.length, left[0].left_], [1, 8000])
})
await test('recipe after cooking', async () => {
  token = (await book('d', 1, { allergies: 'egg' })).token
  await refused(409, `/api/sessions/${S}`, 'POST', { what: 'cooked' })
  assert.equal((await see()).recipe, '')
  time = new Date('2027-03-20T21:00:00')
  await ok(`/api/sessions/${S}`, 'POST', { what: 'cooked' }, { cookie: sam })
  assert.ok((await see()).recipe.includes('flour'))
})
await test('a cancelled class frees the kitchen', async () => {
  S = await add('Bread Saturday', '2027-04-03', '10:00')
  token = (await book('e', 1)).token
  await ok(`/api/sessions/${S}`, 'POST', { what: 'cancel' }, { cookie: sam })
  assert.equal((await see()).state, 'cancelled')
  S = await add('Knife skills', '2027-04-03', '10:00')
  token = (await book('Zed', 2)).token
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('classes_with_benches', {})).content[0].text; assert.ok(t.includes('Knife skills') && !t.includes('Zed')) })
await h.screens([['Shopping', 'whole chicken'], ['Vouchers', 'FIG-'], ['Admin', 'API keys'], ['Classes', 'Knife skills']], { start: '/?admin', publicPages: ['/?bench=' + token] })
await h.done()
