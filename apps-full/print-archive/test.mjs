import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, prints } from './app.mjs'

process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date('2027-03-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let P, token
const post = (path, body, status) => (status ? refused(status, path, 'POST', body, out) : ok(path, 'POST', body, out))
const cat = (q = '') => ok('/api/public/catalogue' + q, 'GET', null, out)
const desk = () => ok('/api/desk')
const order = (extra, status) => post('/api/public/order', { photo: P, size: 'A4', name: 'N', email: 'n@example.test', address: 'a', ...extra }, status)

await test('print size follows the scan', async () => {
  assert.equal(prints({ px_w: 1754, px_h: 1241 }, { w_mm: 210, h_mm: 297 }), true)
  assert.equal(prints({ px_w: 1754, px_h: 1241 }, { w_mm: 297, h_mm: 420 }), false)
  await ok('/api/photos', 'POST', { title: 'Bridge', place: 'River', year: 1920, credit: 'c', rights: 'Public domain', px_w: 2600, px_h: 1800 })
  const p = (await cat('?q=bridge')).photos[0]
  P = p.id
  assert.deepEqual(p.sizes.map((s) => s.name), ['A4', 'A3'])
  assert.equal((await cat('?from=1930')).photos.length, 0)
})
await test('order, pay, print, post', async () => {
  await order({ size: 'A2' }, 409)
  const r = await order({ qty: 2 })
  token = r.token
  assert.equal(r.total, 4200)
  const o = (await desk()).orders[0]
  await refused(409, `/api/orders/${o.id}/printed`, 'POST', {})
  for (const s of ['paid', 'printed', 'posted']) await ok(`/api/orders/${o.id}/${s}`, 'POST', {})
  assert.equal((await ok('/api/public/order/' + token, 'GET', null, out)).state, 'posted')
})
await test('restoring takes it off sale', async () => {
  await ok(`/api/photos/${P}/state`, 'POST', { state: 'restoring' })
  await order({}, 409)
  assert.equal((await cat()).photos[0].sizes.length, 0)
  await ok(`/api/photos/${P}/state`, 'POST', { state: 'available' })
})
await test('memories are checked before showing; licences answered', async () => {
  await post('/api/public/memory', { photo: P, name: 'S', email: 's@example.test', story: 'flood' })
  assert.equal((await cat()).photos[0].memories.length, 0)
  const m = (await desk()).memories[0]
  await ok(`/api/memories/${m.id}`, 'POST', { show: true })
  assert.deepEqual((await cat()).photos[0].memories, [{ name: 'S', story: 'flood' }])
  await post('/api/public/licence', { photo: P, name: 'Gazette', email: 'g@example.test', use: 'article' })
  const l = (await desk()).licences[0]
  await ok(`/api/licences/${l.id}`, 'POST', { yes: true, fee: 2000 })
  await refused(409, `/api/licences/${l.id}`, 'POST', { yes: false })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('search_photographs', { place: 'River' })).content[0].text.includes('Bridge')) })
await h.screens([['Catalogue', 'Add a scan'], ['Settings', 'Webhooks'], ['Orders', 'PR101']], { publicPages: ['/?catalogue', '/?order=' + token] })
await h.done()
