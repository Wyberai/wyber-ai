import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let ids, token, o
const shop = () => ok('/api/public/shop', 'GET', null, out)
const stock = async (name) => (await ok('/api/floor')).items.find((i) => i.name.startsWith(name)).stock
const place = (items, extra = {}, status) => { const body = { name: 'N', email: 'n@example.test', phone: '1', house: '2', street: 'alder road', subs: true, items, ...extra }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }
const floor = async () => (await ok('/api/floor')).orders[0]

await test('streets, hours, stock and age are enforced', async () => {
  ids = Object.fromEntries((await shop()).items.map((i) => [i.name.split(/[ -]/)[0], i.id]))
  await place({ [ids.Sourdough]: 4 }, {}, 409)
  await place({ [ids.Oat]: 1 }, {}, 409)
  await place({ [ids.Semi]: 1 }, { street: 'Elsewhere' }, 409)
  await place({ [ids.Pale]: 1 }, {}, 400)
  time = new Date('2027-03-01T23:00:00')
  await place({ [ids.Semi]: 1 }, {}, 409)
  time = new Date('2027-03-01T10:00:00')
})
await test('stock is held; fee applies under the free limit', async () => {
  const r = await place({ [ids.Sourdough]: 2, [ids['Bananas,']]: 1 })
  token = r.token
  assert.equal(r.total, 900 + 180 + 200)
  assert.equal(await stock('Sourdough'), 1)
})
await test('short items are swapped at no extra cost and not charged', async () => {
  o = await floor()
  const bread = o.lines.find((l) => l.name.startsWith('Sourdough')), banana = o.lines.find((l) => l.name.startsWith('Bananas'))
  await refused(409, `/api/orders/${o.id}/packed`, 'POST', {})
  await refused(409, `/api/orders/${o.id}/lines/${bread.id}`, 'POST', { qty: 1, swap: ids.Pale })
  await ok(`/api/orders/${o.id}/lines/${bread.id}`, 'POST', { qty: 1, swap: ids.Free })
  await ok(`/api/orders/${o.id}/lines/${banana.id}`, 'POST', { qty: 0 })
  await ok(`/api/orders/${o.id}/packed`, 'POST', {})
  const v = await ok('/api/public/order/' + token, 'GET', null, out)
  assert.equal(v.total, 450 + 320 + 200)
  assert.equal(v.canCancel, false)
  assert.equal(await stock('Sourdough'), 0)
  await ok(`/api/orders/${o.id}/delivered`, 'POST', { method: 'cash' })
})
await test('drinks need ID at the door; cancel puts stock back', async () => {
  const a = await place({ [ids.Pale]: 2 }, { over_age: true })
  const b = await place({ [ids.Semi]: 3 })
  await ok(`/api/public/order/${b.token}/cancel`, 'POST', {}, out)
  assert.equal(await stock('Semi'), 24)
  const ale = (await ok('/api/floor')).orders.find((x) => x.ref === a.ref)
  await ok(`/api/orders/${ale.id}/lines/${ale.lines[0].id}`, 'POST', { qty: 2 })
  await ok(`/api/orders/${ale.id}/packed`, 'POST', {})
  await refused(409, `/api/orders/${ale.id}/delivered`, 'POST', { method: 'card' })
  await ok(`/api/orders/${ale.id}/delivered`, 'POST', { method: 'card', id_seen: true })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('low_stock', {})).content[0].text.includes('Sourdough')) })
await h.screens([['Stock', 'Aisle'], ['Settings', 'Webhooks'], ['Orders', 'CS101']], { publicPages: ['/?shop', '/?order=' + token] })
await h.done()
