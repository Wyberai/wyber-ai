import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let l, x
const board = () => ok('/api/board')
const act = (what, body) => ok(`/api/loads/${l}/${what}`, 'POST', body ?? {})
const no = (status, what, body) => refused(status, `/api/loads/${l}/${what}`, 'POST', body ?? {})
const drive = (body, status) => (status ? refused(status, '/api/public/drive/' + x.drive, 'POST', body, out) : ok('/api/public/drive/' + x.drive, 'POST', body, out))

await test('uninsured carriers cannot be booked', async () => {
  await ok('/api/carriers', 'POST', { name: 'Old', email: 'o@example.test', insured: '2027-03-02' })
  await ok('/api/carriers', 'POST', { name: 'Good', email: 'g@example.test', insured: '2028-01-01' })
  l = (await ok('/api/loads', 'POST', { customer: 'C', origin: 'A', destination: 'B', pickup: '2027-03-02', delivery: '2027-03-03', goods: 'x', weight: 10, sell: 50000 })).id
  const [good, old] = (await board()).carriers
  await no(409, 'book', { carrier: old.id, buy: 1 })
  await act('book', { carrier: good.id, buy: 40000 })
  x = (await board()).loads[0]
  assert.equal(x.margin, 10000)
})
await test('the driver sees no money and moves it in order', async () => {
  const v = await ok('/api/public/drive/' + x.drive, 'GET', null, out)
  assert.ok(!('sell' in v) && !('buy' in v))
  await drive({ action: 'delivered', name: 'n' }, 409)
  await drive({ action: 'collected' })
  await drive({ action: 'update', what: 'Traffic on the ring road' })
  await no(409, 'invoiced')
  await drive({ action: 'delivered' }, 400)
  await drive({ action: 'delivered', name: 'Sam' })
})
await test('the customer sees progress, not the carrier or rate', async () => {
  const v = await ok('/api/public/track/' + x.track, 'GET', null, out)
  assert.equal(v.signed, 'Sam')
  assert.ok(!JSON.stringify(v).includes('Good'))
})
await test('invoiced once, after delivery', async () => {
  await act('invoiced'); await no(409, 'invoiced')
  assert.equal((await ok('/api/lanes'))[0].margin, 10000)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('loads', {})).content[0].text; assert.ok(!t.includes(x.drive) && !t.includes(x.track)) })
await h.screens([['Carriers', 'Good'], ['Settings', 'Webhooks'], ['Loads', 'L5001']], { publicPages: ['/?drive=' + x.drive, '/?track=' + x.track] })
await h.done()
