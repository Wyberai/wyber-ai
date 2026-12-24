import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let C, D, token, code
const out = { cookie: '' }
const card = () => ok('/api/public/card/' + token, 'GET', null, out)
const stamp = (count, status) => (status ? refused(status, '/api/stamp', 'POST', { cafe: C, code, count }) : ok('/api/stamp', 'POST', { cafe: C, code, count }))

await test('join once; a second try emails the link', async () => {
  await ok('/api/cafes', 'POST', { name: 'Kettle', need: 4, reward: 'Coffee', colour: '#884422' })
  await ok('/api/cafes', 'POST', { name: 'Beans', need: 6, reward: 'Tea', colour: '#224488' })
  const cafes = (await ok('/api/counter')).cafes
  D = cafes[0].id; C = cafes[1].id
  token = (await ok('/api/public/join', 'POST', { name: 'I', email: 'i@example.test' }, out)).token
  assert.equal((await ok('/api/public/join', 'POST', { name: 'X', email: 'i@example.test' }, out)).token, undefined)
  code = (await card()).code
})
await test('stamps fill a card and carry over', async () => {
  await stamp(3)
  assert.equal((await card()).cards[1].stage, 'one to go')
  const r = await stamp(3)
  assert.deepEqual([r.won, r.stamps], [1, 2])
  await stamp(3, 409)
  await refused(404, '/api/stamp', 'POST', { cafe: C, code: 'NOPE00' })
})
await test('a free cup works once, at its own cafe', async () => {
  const cup = (await card()).cards[1].free[0].code
  await refused(409, '/api/redeem', 'POST', { cafe: D, code: cup })
  await ok('/api/redeem', 'POST', { cafe: C, code: cup })
  await refused(409, '/api/redeem', 'POST', { cafe: C, code: cup })
})
await test('undo soon after, not later', async () => {
  time = new Date('2027-03-10T11:00:00')
  await stamp(1)
  const n = (await ok('/api/counter')).recent[0].n
  await ok(`/api/stamps/${n}/undo`, 'POST', {})
  await refused(409, `/api/stamps/${n}/undo`, 'POST', {})
  await stamp(1)
  time = new Date('2027-03-10T11:30:00')
  await refused(409, `/api/stamps/${(await ok('/api/counter')).recent[0].n}/undo`, 'POST', {})
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('loyalty_report', {})).content[0].text.includes('Kettle')) })
await h.screens([['Cards', 'Customers join at'], ['Me⚙', 'home screen'], ['Counter', 'Lately']], { publicPages: ['/?join', '/?card=' + token] })
await h.done()
