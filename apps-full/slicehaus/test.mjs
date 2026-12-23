import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T12:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let red, leek, token
const menu = (d = '2027-03-02') => ok('/api/public/menu?date=' + d, 'GET', null, out)
const order = (pies, extra = {}, status) => { const body = { date: '2027-03-02', slot: '18:00', name: 'N', email: 'n@example.test', pies, ...extra }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }

await test('limited pies and oven slots sell out', async () => {
  const m = await menu()
  red = m.pies.find((p) => p.name === 'Red').id; leek = m.pies.find((p) => p.name === 'Leek and nduja').id
  token = (await order({ [leek]: 5 })).token
  await order({ [leek]: 2 }, {}, 409)
  await order({ [red]: 4 }, {}, 409)
  await order({ [red]: 3 })
  assert.equal((await menu()).slots.find((s) => s.slot === '18:00').room, 0)
  assert.equal((await menu()).pies.find((p) => p.id === leek).left, 1)
})
await test('dough is fixed once it is proving', async () => {
  await refused(409, '/api/nights', 'POST', { date: '2027-03-02', dough: 60 })
  await refused(409, '/api/nights', 'POST', { date: '2027-03-02', dough: 7 })
  await ok('/api/nights', 'POST', { date: '2027-03-02', dough: 10 })
  await order({ [red]: 3 }, { slot: '19:00' }, 409)
  await ok('/api/nights', 'POST', { date: '2027-03-06', dough: 60 })
})
await test('cancel before the day; collect once paid', async () => {
  await ok(`/api/public/order/${token}/cancel`, 'POST', {}, out)
  assert.equal((await menu()).pies.find((p) => p.id === leek).left, 6)
  time = new Date('2027-03-02T17:00:00')
  const o = (await ok('/api/oven')).orders[0]
  await ok(`/api/orders/${o.id}/next`, 'POST', {})
  await ok(`/api/orders/${o.id}/next`, 'POST', {})
  await refused(409, `/api/orders/${o.id}/next`, 'POST', {})
  await ok(`/api/orders/${o.id}/paid`, 'POST', {})
  await ok(`/api/orders/${o.id}/next`, 'POST', {})
  time = new Date('2027-03-02T19:15:00')
  assert.deepEqual((await menu()).slots.map((s) => s.slot), ['19:30', '20:00'])
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('dough_plan', {})).content[0].text.includes('example.test')) })
await h.screens([['Dough', 'Mix on'], ['Settings', 'Webhooks'], ['Oven', 'Dough balls']], { publicPages: ['/?menu', '/?order=' + token] })
await h.done()
