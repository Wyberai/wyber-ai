import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, abv } from './app.mjs'

// A Wednesday.
const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let sam, token, B
const out = { cookie: '' }
const bar = () => ok('/api/public/bar', 'GET', null, out)
const cellar = () => ok('/api/cellar')
const who = { name: 'N', email: 'n@example.test', adult: true }

await test('a tank holds one brew', async () => {
  sam = await h.staff()
  B = (await cellar()).beers[0].id
  await ok('/api/brews', 'POST', { beer: B, tank: 1, litres: 440, og: 1048 }, { cookie: sam })
  await refused(409, '/api/brews', 'POST', { beer: B, tank: 1, litres: 100, og: 1048 })
})
await test('readings only fall and give the strength', async () => {
  assert.equal(abv(1048, 1010), 5)
  const W = (await cellar()).brews[0].id
  await refused(409, `/api/brews/${W}`, 'POST', { what: 'condition' })
  await refused(409, `/api/brews/${W}`, 'POST', { what: 'package', cans: 1 })
  await ok(`/api/brews/${W}`, 'POST', { what: 'reading', gravity: 1010 })
  await refused(409, `/api/brews/${W}`, 'POST', { what: 'reading', gravity: 1020 })
  await ok(`/api/brews/${W}`, 'POST', { what: 'condition' })
  await refused(400, `/api/brews/${W}`, 'POST', { what: 'package', cans: 5000 })
  await ok(`/api/brews/${W}`, 'POST', { what: 'package', cans: 30 })
  const b = (await bar()).beers[0]
  assert.deepEqual([b.stock, b.abv], [30, 5])
})
await test('orders take stock and give it back', async () => {
  await refused(400, '/api/public/orders', 'POST', { ...who, adult: false, lines: [{ beer: B, count: 1 }] }, out)
  await refused(409, '/api/public/orders', 'POST', { ...who, lines: [{ beer: B, count: 20 }, { beer: B, count: 20 }] }, out)
  token = (await ok('/api/public/orders', 'POST', { ...who, lines: [{ beer: B, count: 12 }] }, out)).token
  assert.equal((await bar()).beers[0].stock, 18)
  await ok('/api/public/order/' + token, 'POST', {}, out)
  assert.equal((await bar()).beers[0].stock, 30)
  await refused(409, '/api/public/order/' + token, 'POST', {}, out)
  token = (await ok('/api/public/orders', 'POST', { ...who, lines: [{ beer: B, count: 6 }] }, out)).token
})
await test('tastings are Friday to Sunday with sixteen seats', async () => {
  const s = (await bar()).sessions[0]
  assert.deepEqual([s.date, s.time], ['2027-03-12', '18:00'])
  const book = { ...who, date: s.date, time: s.time, people: 8 }
  await ok('/api/public/tastings', 'POST', book, out)
  await ok('/api/public/tastings', 'POST', book, out)
  await refused(409, '/api/public/tastings', 'POST', { ...book, people: 1 }, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('cellar_status', {})).content[0].text; assert.ok(t.includes('Weir Pale') && !t.includes('@')) })
await h.screens([['Bar', 'Boxes to collect'], ['Stock', 'Weir Pale'], ['Admin', 'API keys'], ['Tanks', 'New brew']], { start: '/?admin', publicPages: ['/?order=' + token] })
await h.done()
