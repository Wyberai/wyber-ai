import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let L, F, item
const out = { cookie: '' }
const post = (kind, extra = {}) => ok('/api/public/report', 'POST', { kind, what: 'Keys with red fob', category: 'keys', colour: 'Red', area: 'Market', secret: 'brass number 14', email: `${kind}@example.com`, ...extra }, out)
const mine = (t) => ok('/api/public/mine/' + t, 'GET', null, out)
const board = () => ok('/api/public/board', 'GET', null, out)

await test('posts never show the hidden detail or email', async () => {
  await refused(400, '/api/public/report', 'POST', { kind: 'lost', what: 'x', category: 'keys', area: 'a', email: 'a@b.co' }, out)
  L = (await post('lost')).token
  F = (await post('found')).token
  const d = await board(), s = JSON.stringify(d)
  assert.deepEqual([d.items.length, s.includes('brass'), s.includes('example.com'), s.includes(L)], [2, false, false, false])
  item = d.items.find((i) => i.kind === 'found').id
})
await test('likely matches are suggested', async () => {
  await post('found', { category: 'bag', what: 'Blue bag', email: 'bag@example.com' })
  assert.equal((await mine(L)).matches.length, 1)
  assert.ok((await ok('/api/moderate')).outbox.some((m) => m.recipient === 'lost@example.com'))
})
await test('emails swap only when a claim is accepted', async () => {
  await ok('/api/public/claim', 'POST', { item, proof: 'brass number 14', email: 'owner@example.com' }, out)
  const v = await mine(F)
  assert.deepEqual([v.claims[0].proof, JSON.stringify(v).includes('owner@')], ['brass number 14', false])
  await refused(404, '/api/public/mine/' + L, 'POST', { what: 'accept', claim: v.claims[0].id }, out)
  await ok('/api/public/mine/' + F, 'POST', { what: 'accept', claim: v.claims[0].id }, out)
  const mail = (await ok('/api/moderate')).outbox
  assert.ok(mail.some((m) => m.recipient === 'owner@example.com' && m.body.includes('found@example.com')))
  assert.equal((await mine(F)).state, 'matched')
})
await test('returned things leave the board', async () => {
  await ok('/api/public/mine/' + F, 'POST', { what: 'returned' }, out)
  assert.ok(!(await board()).items.some((i) => i.id === item))
  await refused(404, '/api/public/claim', 'POST', { item, proof: 'p', email: 'x@example.com' }, out)
  const mcp = await h.mcp()
  assert.ok((await mcp('search_lost_and_found', { q: 'bag' })).content[0].text.includes('Blue bag'))
})
await h.screens([['Mail', 'Messages'], ['Me⚙', 'home screen'], ['Posts', 'public board']], { publicPages: ['/?board', '/?post=' + L] })
await h.done()
