import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, price, readyBy } from './app.mjs'

// A Thursday.
let time = new Date('2027-03-11T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, J
const out = { cookie: '' }
const pdf = Buffer.from('%PDF-1.4 test').toString('base64')
const file = (t, extra, status) => status ? refused(status, '/api/public/order/' + t, 'POST', { what: 'file', filename: 'a.pdf', data: pdf, ...extra }, out) : ok('/api/public/order/' + t, 'POST', { what: 'file', filename: 'a.pdf', data: pdf, ...extra }, out)
const jobs = async () => (await ok('/api/jobs')).jobs
const act = (what, note) => ok(`/api/jobs/${J}`, 'POST', { what, note }, { cookie: sam })
const no = (what) => refused(409, `/api/jobs/${J}`, 'POST', { what, note: 'x' })
const mine = () => ok('/api/public/order/' + token, 'GET', null, out)

await test('price and the three working days', async () => {
  assert.deepEqual([price('Leaflets', 100, 'Standard'), price('Leaflets', 500, 'Standard'), price('Leaflets', 100, 'Heavy')], [2460, 5100, 3075])
  assert.equal(readyBy('2027-03-11'), '2027-03-16')
  await refused(400, '/api/public/price?product=Gold&quantity=1&stock=Heavy', 'GET', null, out)
})
await test('files are checked by their bytes', async () => {
  token = (await ok('/api/public/orders', 'POST', { product: 'Leaflets', quantity: 100, stock: 'Standard', name: 'Ann', email: 'a@example.test' }, out)).token
  await file(token, { filename: 'a.exe' }, 400)
  await file(token, { data: Buffer.from('<script>').toString('base64') }, 400)
  await file(token, { filename: 'a.png' }, 400)
  assert.equal((await file(token, {})).state, 'checking')
})
await test('nothing prints without approval', async () => {
  sam = await h.staff()
  J = (await jobs())[0].id
  await refused(409, '/api/public/order/' + token, 'POST', { what: 'approve' }, out)
  await act('reject', 'No bleed')
  assert.equal((await mine()).state, 'fix')
  await file(token, {})
  assert.equal((await ok(`/api/jobs/${J}/file`, 'GET', null, { cookie: sam })).data, pdf)
  await refused(401, `/api/jobs/${J}/file`, 'GET', null, out)
  await act('proof', 'Bleed and fonts fine')
  const v = await ok('/api/public/order/' + token, 'POST', { what: 'approve' }, out)
  assert.deepEqual([v.state, v.due], ['printing', '2027-03-16'])
  await file(token, {}, 409)
})
await test('ready, paid, collected', async () => {
  await no('collected')
  await act('ready')
  await no('collected')
  await act('paid')
  await act('collected')
  assert.equal((await jobs()).length, 0)
  token = (await ok('/api/public/orders', 'POST', { product: 'Posters', quantity: 5, stock: 'Heavy', name: 'Bo', email: 'b@example.test' }, out)).token
  await file(token, {})
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('print_price', { product: 'Stickers', quantity: 50, stock: 'Standard' })).content[0].text; assert.ok(t.includes('1450')) })
await h.screens([['Admin', 'API keys'], ['Jobs', 'Bo']], { start: '/?admin', publicPages: ['/?order=' + token] })
await h.done()
