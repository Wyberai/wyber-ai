import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let A, B
const focus = (cookie) => ok('/api/focus', 'GET', null, cookie ? { cookie } : {})
const post = (b, a, body = {}, status) => (status ? refused(status, `/api/blocks/${b}/${a}`, 'POST', body) : ok(`/api/blocks/${b}/${a}`, 'POST', body))

await test('one block at a time', async () => {
  await ok('/api/blocks', 'POST', { title: 'Essay', minutes: 25 })
  await ok('/api/blocks', 'POST', { title: 'Maths' })
  const d = await focus()
  ;[A, B] = d.blocks.map((b) => b.id)
  await post(A, 'start')
  await post(B, 'start', {}, 409)
  await post(A, 'finish', {}, 409)
  await post(A, 'pull', { what: 'Phone' })
})
await test('sitting it out grows a tree', async () => {
  time = new Date('2027-03-10T09:25:00')
  await post(A, 'finish')
  const f = (await focus()).forest
  assert.deepEqual([f.trees, f.minutes, f.today, f.bestHour, f.streak, f.pulls[0]], [1, 25, 1, 9, 1, { name: 'phone', value: 1 }])
})
await test('giving up withers it', async () => {
  await post(B, 'start')
  await post(B, 'giveup')
  const f = (await focus()).forest
  assert.deepEqual([f.trees, f.grove.filter((t) => t.state === 'withered').length], [1, 1])
  await refused(409, `/api/blocks/${B}`, 'DELETE')
})
await test('private forests', async () => { const sam = await h.staff(); assert.equal((await focus(sam)).forest.trees, 0); await refused(404, `/api/blocks/${A}/start`, 'POST', {}, { cookie: sam }) })
await test('MCP', async () => { const mcp = await h.mcp(); await mcp('queue_block', { title: 'Reading' }); assert.ok((await mcp('focus_report', {})).content[0].text.includes('25')) })
await h.screens([['Forest', 'Minutes a day'], ['Me⚙', 'home screen'], ['Grow', 'Reading']])
await h.done()
