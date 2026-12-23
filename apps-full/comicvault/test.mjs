import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let token, C
const post = (path, body, status) => (status ? refused(status, path, 'POST', body, out) : ok(path, 'POST', body, out))
const stock = () => ok('/api/stock')
const add = (extra) => ok('/api/copies', 'POST', { series: 'Ferry', issue: 3, year: 1987, grade: 'Fine', defects: 'crease', price: 1000, cost: 300, box: 'A1', ...extra })

await test('defects must be written; want lists are matched by grade', async () => {
  const w = await post('/api/public/want', { email: 'w@example.test', series: 'ferry', issue: 3, lowest: 'Very good' })
  token = w.token
  await refused(400, '/api/copies', 'POST', { series: 'Ferry', issue: 3, year: 1987, grade: 'Fine', defects: '', price: 1, box: 'A' })
  assert.equal((await add({ grade: 'Poor' })).told, 0)
  assert.equal((await add({})).told, 1)
})
await test('search by minimum grade', async () => {
  const d = await ok('/api/public/stock?q=fer&grade=Good', 'GET', null, out)
  assert.deepEqual(d.copies.map((c) => c.grade), ['Fine'])
  assert.ok(!('cost' in d.copies[0]))
  C = d.copies[0].id
})
await test('one holder; holds lapse; a second visit gets no link', async () => {
  assert.equal((await post('/api/public/hold', { copy: C, name: 'W', email: 'w@example.test' })).emailed, true)
  await post('/api/public/hold', { copy: C, name: 'X', email: 'x@example.test' }, 409)
  assert.equal((await ok('/api/public/mine/' + token, 'GET', null, out)).holds.length, 1)
  time = new Date('2027-03-05T09:00:00')
  assert.equal((await ok('/api/public/mine/' + token, 'GET', null, out)).holds.length, 0)
  assert.equal((await stock()).copies.find((c) => c.id === C).state, 'in box')
})
await test('sale, margin and buying in', async () => {
  await ok(`/api/copies/${C}/sell`, 'POST', { price: 900 })
  await refused(409, `/api/copies/${C}/sell`, 'POST', {})
  const d = await stock()
  assert.deepEqual([d.takings, d.margin], [900, 600])
  await post('/api/public/sellus', { name: 'G', email: 'g@example.test', what: 'box', count: 10 })
  const o = (await stock()).offers[0]
  await ok(`/api/offers/${o.id}`, 'POST', { offer: 5000 })
  await refused(409, `/api/offers/${o.id}`, 'POST', { offer: 0 })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('search_back_issues', {})).content[0].text.includes('Poor')) })
await h.screens([['Grade a comic', 'Most wanted'], ['Offered to us', 'box'], ['Settings', 'Webhooks'], ['Boxes', 'Sold this month']], { publicPages: ['/?stock', '/?mine=' + token] })
await h.done()
