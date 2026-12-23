import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let D, sam, token
const out = { cookie: '' }
const home = (cookie) => ok('/api/home', 'GET', null, cookie ? { cookie } : {})

await test('idea to planned to done', async () => {
  D = (await ok('/api/deeds', 'POST', { what: 'Bake', who: 'night crew' })).id
  assert.equal((await home()).mine[0].stage, 'idea')
  await refused(400, '/api/deeds/' + D, 'POST', { what: 'plan', plan: '2027-03-01' })
  await ok('/api/deeds/' + D, 'POST', { what: 'plan', plan: '2027-03-12' })
  await ok('/api/deeds/' + D, 'POST', { what: 'done' })
  await refused(409, '/api/deeds/' + D, 'POST', { what: 'done' })
  token = (await home()).mine[0].token
})
await test('the wall shows only what is shared, without who for', async () => {
  sam = await h.staff()
  assert.equal((await home(sam)).wall.length, 0)
  await ok('/api/deeds/' + D, 'POST', { what: 'share' })
  const w = (await home(sam)).wall[0]
  assert.ok(!('who' in w) && !('token' in w))
  await refused(404, '/api/deeds/' + D, 'DELETE', null, { cookie: sam })
  await ok('/api/deeds', 'POST', { what: 'Passed on', state: 'done', shared: true, parent: D }, { cookie: sam })
  assert.equal((await home(sam)).mine[0].links, 2)
})
await test('thanks come from the card, once', async () => {
  await ok('/api/public/card/' + token, 'POST', { thanks: 'Lovely' }, out)
  await refused(409, '/api/public/card/' + token, 'POST', { thanks: 'again' }, out)
  time = new Date('2027-03-17T09:00:00')
  await ok('/api/deeds', 'POST', { what: 'Another', state: 'done' })
  const d = await home()
  assert.deepEqual([d.weeks, d.thanked], [2, 1])
})
await test('MCP', async () => { const mcp = await h.mcp(); await mcp('note_kindness_idea', { what: 'Water the plants' }); assert.ok((await mcp('kindness_today', {})).content[0].text.includes('prompt')) })
await h.screens([['Wall', 'Passed on'], ['My loop', 'Weeks running'], ['Me⚙', 'home screen'], ['Today', 'nudge']], { publicPages: ['/?thank=' + token] })
await h.done()
