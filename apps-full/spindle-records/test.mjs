import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let a, b
const racks = () => ok('/api/racks')
const buy = (artist, title, extra) => ok('/api/copies', 'POST', { artist, title, genre: 'jazz', vinyl: 'NM', sleeve: 'VG', cost: 500, price: 1500, seller: 'S', ...extra })
const hold = (copy, who = 'x', status) => { const body = { copy, name: who, email: who + '@example.test' }; return status ? refused(status, '/api/public/hold', 'POST', body, out) : ok('/api/public/hold', 'POST', body, out) }

await test('the want list is told when stock arrives', async () => {
  await ok('/api/public/want', 'POST', { artist: 'kessler', title: '', email: 'w@example.test' }, out)
  assert.equal((await buy('Kessler', 'Four Rooms', { year: 1964 })).told, 1)
  assert.equal((await buy('Other', 'Thing')).told, 0)
  await refused(400, '/api/copies', 'POST', { artist: 'A', title: 'B', genre: 'g', vinyl: 'poor', sleeve: 'VG', cost: 1, price: 2, seller: 's' })
  ;[b, a] = (await racks()).copies
  assert.equal(a.stage, 'rare')
})
await test('the shop page never shows cost or seller', async () => {
  const c = (await ok('/api/public/crates?q=kess', 'GET', null, out)).copies
  assert.equal(c.length, 1)
  assert.ok(!('cost' in c[0]) && !('seller' in c[0]) && !('hold_email' in c[0]))
})
await test('one holder at a time, and holds lapse', async () => {
  await hold(a.id)
  await hold(a.id, 'y', 409)
  time = new Date('2027-03-06T10:00:00')
  await hold(a.id, 'y')
})
await test('sold once, margin from what was paid', async () => {
  await ok(`/api/copies/${a.id}/sell`, 'POST', { price: 1200 })
  await refused(409, `/api/copies/${a.id}/sell`, 'POST', {})
  await hold(a.id, 'z', 409)
  const m = await ok('/api/margin')
  assert.deepEqual([m.sold, m.takings, m.margin, m.tied], [1, 1200, 700, 500])
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('search_stock', { q: 'Other' })).content[0].text.includes(b.sku)) })
await h.screens([['Money', 'Tied up'], ['Settings', 'Webhooks'], ['Racks', 'Wanted']], { publicPages: ['/?crates'] })
await h.done()
