import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let a, b, l
const at = (d) => { time = new Date(d + 'T09:00:00') }
const reserve = (member, item = 'tent', start = '2027-03-01') => ok('/api/loans', 'POST', { item, member: member.id, start })
const cant = (status, member, item = 'tent', start = '2027-03-01') => refused(status, '/api/loans', 'POST', { item, member: member.id, start })
const post = (what, body) => ok(`/api/loans/${l}/${what}`, 'POST', body ?? {})

await test('one tent is never promised twice', async () => {
  for (const n of ['a', 'b']) await ok('/api/members', 'POST', { name: n.toUpperCase(), email: n + '@example.test' })
  ;[a, b] = await ok('/api/members')
  l = (await reserve(a)).id
  await cant(409, b)
  await cant(409, b, 'tent', '2027-03-10')
  await reserve(b, 'tent', '2027-03-20')
  await cant(400, b, 'drill', '2027-02-01')
})
await test('renewal gives way to the next reservation', async () => {
  await post('lend')
  await refused(409, `/api/loans/${l}/renew`, 'POST', {})
})
await test('late returns are fined and block borrowing', async () => {
  at('2027-03-18')
  assert.equal((await ok('/api/shelf')).live.find((x) => x.id === l).status, 'overdue')
  assert.equal((await ok('/api/shelf')).items.find((x) => x.id === 'tent').available, 0)
  assert.equal((await post('return', {})).fine, 600)
  await cant(409, a, 'drill', '2027-03-18')
  await ok(`/api/members/${a.id}/paid`, 'POST', {})
  await reserve(a, 'drill', '2027-03-18')
})
await test('damaged things leave the shelf until repaired', async () => {
  l = (await ok('/api/shelf')).live.find((x) => x.item === 'drill').id
  await post('lend')
  await refused(400, `/api/loans/${l}/return`, 'POST', { damaged: true })
  await post('return', { damaged: true, note: 'Chuck stuck' })
  assert.equal((await ok('/api/shelf')).items.find((x) => x.id === 'drill').copies, 1)
  await ok('/api/items/drill/repaired', 'POST', {})
})
await test('members act only on their own loans', async () => {
  const theirs = (await ok('/api/shelf')).live.find((x) => x.member === b.id).id
  await refused(404, '/api/public/me/' + a.token, 'POST', { action: 'cancel', loan: theirs }, out)
  const me = await ok('/api/public/me/' + b.token, 'POST', { action: 'cancel', loan: theirs }, out)
  assert.equal(me.loans.length, 0)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('shelf', {})).content[0].text.includes(a.token)) })
await h.screens([['Members', 'Their page'], ['Settings', 'Webhooks'], ['Shelf', 'Projector']], { publicPages: ['/?shelf', '/?me=' + a.token] })
await h.done()
