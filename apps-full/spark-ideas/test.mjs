import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, tagsOf } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let A, B, sam
const ideas = (cookie) => ok('/api/ideas', 'GET', null, cookie ? { cookie } : {})
const catch_ = (body, ref) => ok('/api/sparks', 'POST', { body, ref })

await test('captured once, tags read', async () => {
  assert.deepEqual(tagsOf('x #Home and #home #a'), ['home'])
  await catch_('Tool shelf #street', 'r1')
  await catch_('Tool shelf #street', 'r1')
  await catch_('Fuse labels')
  const d = await ideas()
  assert.equal(d.sparks.length, 2)
  ;[B, A] = d.sparks.map((s) => s.id)
  assert.equal(d.resurface, null)
})
await test('a step makes it grow; links go both ways', async () => {
  await ok(`/api/sparks/${A}/step`, 'POST', { what: 'Ask next door' })
  await ok(`/api/sparks/${A}/link`, 'POST', { to: B })
  await refused(400, `/api/sparks/${A}/link`, 'POST', { to: A })
  let d = await ideas()
  const a = d.sparks.find((s) => s.id === A)
  assert.deepEqual([a.stage, a.links[0].id, d.sparks.find((s) => s.id === B).links[0].id], ['growing', B, A])
  await ok(`/api/sparks/${A}/step`, 'POST', { tick: a.steps[0].id })
  await ok(`/api/sparks/${B}/link`, 'POST', { to: A })
  d = await ideas()
  assert.deepEqual([d.sparks.find((s) => s.id === A).links.length, !!d.sparks.find((s) => s.id === A).steps[0].done], [0, true])
})
await test('forgotten ideas come back; shipped ones do not', async () => {
  time = new Date('2027-04-01T09:00:00')
  await ok(`/api/sparks/${A}/ship`, 'POST', {})
  await refused(409, `/api/sparks/${A}/ship`, 'POST', {})
  assert.equal((await ideas()).resurface.id, B)
})
await test('ideas are private; export and MCP', async () => {
  sam = await h.staff()
  assert.equal((await ideas(sam)).sparks.length, 0)
  await refused(404, '/api/sparks/' + A, 'DELETE', null, { cookie: sam })
  assert.equal((await ok('/api/export')).rows.length, 3)
  const mcp = await h.mcp()
  await mcp('catch_idea', { body: 'Kite day #street' })
  assert.ok((await mcp('search_ideas', { q: '#street' })).content[0].text.includes('Kite'))
})
await h.screens([['Ideas', 'Download my ideas'], ['Me⚙', 'home screen'], ['Catch', 'Latest']])
await h.done()
