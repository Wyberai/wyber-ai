import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-06-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let a, token
const base = { boat: 'Boat', lengthCm: 750, arrive: '2027-06-01', depart: '2027-06-04', skipper: 'S', email: 's@example.test' }
const get = async () => (await ok('/api/harbour')).stays.find((s) => s.id === a)
const post = (what, body) => ok(`/api/stays/${a}/${what}`, 'POST', body ?? {})
const no = (status, what, body) => refused(status, `/api/stays/${a}/${what}`, 'POST', body ?? {})

await test('the smallest berth that fits; no overlaps', async () => {
  const r = await ok('/api/stays', 'POST', base); a = r.id
  assert.equal(r.berth, 'A1')
  await refused(409, '/api/stays', 'POST', { ...base, berth: 'A1', arrive: '2027-06-03', depart: '2027-06-05' })
  await ok('/api/stays', 'POST', { ...base, berth: 'A1', arrive: '2027-06-04', depart: '2027-06-06' })
  await refused(409, '/api/stays', 'POST', { ...base, berth: 'A2', lengthCm: 900 })
})
await test('extending and moving respect other boats', async () => {
  await no(409, 'extend', { depart: '2027-06-05' })
  await no(404, 'move', { berth: 'Z9' })
  await post('move', { berth: 'A2' })
  await post('extend', { depart: '2027-06-05' })
})
await test('the bill is nights by metre, plus extras', async () => {
  await post('arrive')
  await post('extra', { what: 'Shore power', amount: 500 })
  assert.equal((await get()).bill.total, 4 * 8 * 250 + 500)
  time = new Date('2027-06-03T09:00:00')
  await no(409, 'depart')
  await no(409, 'pay', { amount: 999999 })
  token = (await get()).token
  await post('pay', { amount: 4500 })
  await post('depart')
  assert.equal((await ok('/api/public/stay/' + token, 'GET', null, out)).bill.owing, 0)
})
await test('visitors reserve without seeing other boats', async () => {
  assert.deepEqual(await ok('/api/public/reserve', 'POST', { ...base, boat: 'Visitor', arrive: '2027-06-03', depart: '2027-06-04', berth: 'B4' }, out), { ok: true })
  assert.equal((await ok('/api/harbour')).stays.find((s) => s.boat === 'Visitor').berth, 'A1')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('harbour', {})).content[0].text.includes(token)) })
await h.screens([['Settings', 'Webhooks'], ['Harbour', 'Visitor']], { publicPages: ['/?reserve', '/?stay=' + token] })
await h.done()
