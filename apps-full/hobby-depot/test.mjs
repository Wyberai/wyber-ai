import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T10:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let K, a, b
const order = (items, status) => { const body = { name: 'N', email: 'n@example.test', address: 'a', items }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }
const view = (t) => ok('/api/public/order/' + t, 'GET', null, out)
const act = (t, body, status) => (status ? refused(status, '/api/public/order/' + t, 'POST', body, out) : ok('/api/public/order/' + t, 'POST', body, out))
const depot = () => ok('/api/depot')
const kit = async (n) => (await depot()).kits.find((k) => k.name.startsWith(n))

await test('filters by age and hours', async () => {
  const d = await ok('/api/public/kits?age=10&hours=8', 'GET', null, out)
  assert.deepEqual(d.kits.map((k) => k.name), ['Balsa glider', 'Cross-stitch fox'])
  K = Object.fromEntries((await ok('/api/public/kits', 'GET', null, out)).kits.map((k) => [k.name.split(' ')[0], k.id]))
})
await test('back orders queue and fill in turn', async () => {
  a = (await order({ [K['Cross-stitch']]: 2 })).token
  b = (await order({ [K['Cross-stitch']]: 1 })).token
  await order({ [K['Cross-stitch']]: 8 }, 409)
  const r = await ok(`/api/kits/${K['Cross-stitch']}/arrive`, 'POST', { qty: 2 })
  assert.equal(r.filled, 1)
  assert.equal((await view(a)).lines[0].state, 'to send')
  assert.equal((await view(b)).lines[0].state, 'waiting')
  assert.equal((await order({ [K['Cross-stitch']]: 1 })).waiting, 1)
})
await test('cancelling frees boxes for the next in line', async () => {
  await act(a, { action: 'cancel', line: (await view(a)).lines[0].id })
  assert.equal((await view(b)).lines[0].state, 'to send')
  assert.equal((await view(a)).total, 0)
})
await test('retired kits sell out and stop', async () => {
  await ok('/api/kits', 'POST', { name: 'Balsa glider', craft: 'Models', age: 8, skill: 1, hours: 3, price: 1400, parts: 'Wing, Glue', retired: true })
  await order({ [K.Balsa]: 10 })
  await order({ [K.Balsa]: 10 }, 409)
})
await test('missing parts only for sent kits', async () => {
  const l = (await view(b)).lines[0]
  await act(b, { action: 'missing', line: l.id, part: 'Hoop' }, 409)
  await ok(`/api/lines/${l.id}/send`, 'POST', {})
  await act(b, { action: 'cancel', line: l.id }, 409)
  await act(b, { action: 'missing', line: l.id, part: 'Kettle' }, 400)
  await act(b, { action: 'missing', line: l.id, part: 'Hoop' })
  await act(b, { action: 'missing', line: l.id, part: 'Hoop' }, 409)
  const m = (await depot()).missing[0]
  await ok(`/api/missing/${m.id}/sent`, 'POST', {})
  assert.ok((await view(b)).lines[0].missing[0].sent)
  assert.equal((await kit('Cross')).stock, 0)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('find_kits', { age: 10 })).content[0].text.includes('Cross-stitch')) })
await h.screens([['Kits', 'Waiting'], ['Settings', 'Webhooks'], ['To send', 'Missing parts']], { publicPages: ['/?kits', '/?order=' + b] })
await h.done()
