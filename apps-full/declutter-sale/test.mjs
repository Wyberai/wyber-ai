import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T12:00:00') })
const { test, ok, refused } = h
await h.owner()
let A, B
const out = { cookie: '' }
const sale = () => ok('/api/sale')
const offer = (lid, email, amount) => ok(`/api/public/stall/${lid}/offer`, 'POST', { name: 'B', email, amount }, out)

await test('listings, with a photo checked', async () => {
  await refused(400, '/api/listings', 'POST', { title: 'x', price: 100, photo: 'data:text/html;base64,aGk=' })
  await refused(400, '/api/listings', 'POST', { title: 'x', price: 100, lowest: 200 })
  await ok('/api/listings', 'POST', { title: 'Table', price: 3000, lowest: 2000, photo: 'data:image/png;base64,iVBORw0KGgo=' })
  await ok('/api/listings', 'POST', { title: 'Bike', price: 1000 })
  ;[B, A] = (await sale()).listings.map((l) => l.id)
})
await test('offers below the floor are turned down unseen', async () => {
  assert.ok((await offer(A, 'low@example.test', 500)).message.includes('below'))
  assert.equal((await sale()).listings.find((l) => l.id === A).stage, 'listed')
  await offer(A, 'one@example.test', 2500)
  await offer(A, 'two@example.test', 2800)
  await refused(409, `/api/public/stall/${A}/offer`, 'POST', { name: 'B', email: 'one@example.test', amount: 2600 }, out)
  assert.equal((await sale()).listings.find((l) => l.id === A).stage, 'offer in')
})
await test('accepting one declines the rest', async () => {
  const offers = (await sale()).listings.find((l) => l.id === A).offers
  await ok(`/api/offers/${offers[0].id}`, 'POST', { accept: true })
  await refused(409, `/api/offers/${offers[1].id}`, 'POST', { accept: true })
  const d = await sale()
  assert.deepEqual([d.listings.find((l) => l.id === A).offers.filter((o) => o.answer === 'declined').length, d.made.n, d.made.c], [2, 2800, 1])
})
await test('the public page hides the private figures', async () => {
  const p = await ok('/api/public/stall', 'GET', null, out)
  const s = JSON.stringify(p)
  assert.equal(s.includes('lowest') || s.includes('example.test') || s.includes('offers'), false)
  await ok(`/api/listings/${B}/sold`, 'POST', { amount: 900 })
  assert.equal((await sale()).made.n, 3700)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('sale_total', {})).content[0].text.includes('37')) })
await h.screens([['Add', 'List something'], ['Me⚙', 'home screen'], ['Stall', 'Table']], { publicPages: ['/?stall'] })
await h.done()
