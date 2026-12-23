import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let sam, F, token, D
const out = { cookie: '' }
const desk = () => ok('/api/desk')
const act = (b, cookie) => ok(`/api/families/${F}`, 'POST', b, cookie ? { cookie } : {})
const mine = () => ok('/api/public/family/' + token, 'GET', null, out)
const post = (b) => ok('/api/public/family/' + token, 'POST', b, out)

await test('urgent calls come first', async () => {
  await ok('/api/public/calls', 'POST', { name: 'A', phone: '1' }, out)
  await ok('/api/public/calls', 'POST', { name: 'B', phone: '2', urgent: true }, out)
  sam = await h.staff()
  const calls = (await desk()).calls
  assert.equal(calls[0].name, 'B')
  await ok(`/api/calls/${calls[0].id}`, 'POST', {}, { cookie: sam })
  await refused(409, `/api/calls/${calls[0].id}`, 'POST', {})
})
await test('one main service in the estimate', async () => {
  ;({ id: F, token } = await ok('/api/families', 'POST', { remembering: 'C', contact: 'D', phone: '3' }, { cookie: sam }))
  D = await desk()
  const p = (name) => D.prices.find((x) => x.name === name).id
  await act({ what: 'add', price: p('Simple cremation') }, sam)
  await act({ what: 'add', price: p('Attended service') }, sam)
  await act({ what: 'add', price: p('Flowers') }, sam)
  const v = await mine()
  assert.deepEqual([v.lines.length, v.total, v.service], [2, 287000, 'Attended service'])
  await ok(`/api/prices/${p('Flowers')}`, 'POST', { price: 99000 })
  assert.equal((await mine()).total, 287000)
})
await test('the chapel is not double booked', async () => {
  await act({ what: 'date', date: '2027-03-19', time: '10:00' }, sam)
  const other = await ok('/api/families', 'POST', { remembering: 'E', contact: 'F', phone: '4' })
  await refused(409, `/api/families/${other.id}`, 'POST', { what: 'date', date: '2027-03-19', time: '10:00' })
})
await test('family approves the exact wording', async () => {
  await act({ what: 'wording', wording: 'First' }, sam)
  await act({ what: 'wording', wording: 'Second' }, sam)
  await refused(409, '/api/public/family/' + token, 'POST', { what: 'approve', wording: 'First' }, out)
  assert.ok((await post({ what: 'approve', wording: 'Second' })).approved)
  await act({ what: 'wording', wording: 'Third' }, sam)
  const v = await mine()
  assert.equal(v.approved, null)
  await post({ what: 'task', task: v.tasks[0].id })
  await refused(409, '/api/public/family/' + token, 'POST', { what: 'task', task: v.tasks.find((t) => t.whose === 'us').id }, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('price_list', {})).content[0].text; assert.ok(t.includes('Woodland burial')) })
await h.screens([['Families', 'Open a file'], ['Admin', 'Printed prices'], ['Calls', 'Calls to return']], { start: '/?admin', publicPages: ['/?family=' + token] })
await h.done()
