import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T10:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let tide, birds, token
const shop = () => ok('/api/shop')
const ask = (book, who) => ok('/api/public/request', 'POST', { book, name: who, email: who + '@example.test' }, out)
const bk = async (bid) => (await shop()).books.find((b) => b.id === bid)

await test('ISBNs are checked', async () => {
  await refused(400, '/api/books', 'POST', { isbn: '9780000000018', title: 'x', author: 'y', tag: 'z', price: 1 })
  const b = (await shop()).books
  tide = b.find((x) => x.title === 'Tidewater').id; birds = b.find((x) => x.title === 'Night Birds of the Coast').id
})
await test('set aside copies leave the shelf', async () => {
  assert.equal((await ask(tide, 'a')).inStore, true)
  assert.equal((await ask(tide, 'b')).inStore, true)
  assert.equal((await ask(tide, 'c')).inStore, false)
  assert.equal((await bk(tide)).shelf, 0)
  await refused(409, `/api/books/${tide}/sell`, 'POST', {})
})
await test('a special order goes from asked to collected', async () => {
  await ask(birds, 'a')
  const o = (await shop()).orders.find((x) => x.book === birds)
  await ok('/api/orders/' + o.id, 'POST', { action: 'ordered' })
  await refused(409, '/api/orders/' + o.id, 'POST', { action: 'collected' })
  await ok('/api/orders/' + o.id, 'POST', { action: 'arrived' })
  await ok('/api/orders/' + o.id, 'POST', { action: 'collected' })
  assert.equal((await bk(birds)).stock, 0)
  assert.equal((await shop()).takings.total, 2200)
})
await test('suggestions come from what they bought', async () => {
  token = (await shop()).readers.find((r) => r.name === 'a').token
  const me = await ok('/api/public/me/' + token, 'GET', null, out)
  assert.equal(me.next[0].title, 'How Rivers Decide')
  assert.equal(me.read[0].title, 'Night Birds of the Coast')
})
await test('the public page gives away nothing about others', async () => {
  const t = JSON.stringify(await ok('/api/public/books', 'GET', null, out))
  assert.ok(!t.includes('example.test') && !t.includes('"stock"'))
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('special_orders', {})).content[0].text; assert.ok(!t.includes(token) && !t.includes('example.test')) })
await h.screens([['Shelves', 'Tidewater'], ['Readers', 'a@example.test'], ['Settings', 'Webhooks'], ['Orders', 'Special orders']], { publicPages: ['/?shelves', '/?me=' + token] })
await h.done()
