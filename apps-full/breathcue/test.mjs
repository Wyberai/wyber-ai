import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T21:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let P, Q, G, sam
const home = () => ok('/api/breathe')

await test('ready patterns, and your own', async () => {
  const d = await home()
  assert.equal(d.patterns.length, 4)
  ;[P, Q] = d.patterns.map((p) => p.id)
  await refused(400, '/api/patterns', 'POST', { name: 'x', in_: 0, out_: 5 })
  await ok('/api/patterns', 'POST', { name: 'Mine', in_: 3, out_: 5 })
})
await test('a go is timed by the server', async () => {
  await refused(400, '/api/goes', 'POST', { pattern: Q, before: 9 })
  G = (await ok('/api/goes', 'POST', { pattern: Q, before: 5 })).id
  time = new Date('2027-03-10T21:02:00')
  await ok(`/api/goes/${G}`, 'POST', { after: 2, seconds: 99999 })
  await refused(409, `/api/goes/${G}`, 'POST', { after: 1 })
  const d = await home()
  assert.deepEqual([d.total, d.helps[0].drop, d.suggested, d.streak], [120, 3, Q, 1])
})
await test('history is private and protected', async () => {
  sam = await h.staff()
  assert.equal((await ok('/api/breathe', 'GET', null, { cookie: sam })).recent.length, 0)
  await refused(404, `/api/goes/${G}`, 'POST', { after: 1 }, { cookie: sam })
  await refused(409, '/api/patterns/' + Q, 'DELETE')
  await ok('/api/patterns/' + P, 'DELETE')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('what_helps', {})).content[0].text.includes('average_drop')) })
await h.screens([['Helps', 'How much lighter after'], ['Patterns', 'Your own pattern'], ['Me⚙', 'home screen'], ['Breathe', 'Tap to begin']])
await h.done()
