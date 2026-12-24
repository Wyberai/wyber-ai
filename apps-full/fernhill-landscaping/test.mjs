import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, suits } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let F, token, G, sam
const out = { cookie: '' }
const mine = () => ok('/api/public/garden/' + token, 'GET', null, out)
const act = (b) => ok('/api/public/garden/' + token, 'POST', b, out)
const work = (b, cookie) => ok(`/api/gardens/${G}`, 'POST', b, cookie ? { cookie } : {})
const no = (b, s = 409) => refused(s, `/api/gardens/${G}`, 'POST', b)

await test('two visits a day', async () => {
  F = await ok('/api/public/firm', 'GET', null, out)
  const body = { visit: F.visits[0], name: 'Jo', address: 'A', want: 'x', hours: 1, phone: '1', email: 'jo@example.test' }
  token = (await ok('/api/public/gardens', 'POST', body, out)).token
  await ok('/api/public/gardens', 'POST', body, out)
  await refused(409, '/api/public/gardens', 'POST', body, out)
})
await test('plants must suit the ground', async () => {
  sam = await h.staff()
  G = (await ok('/api/yard')).gardens[0].id
  await no({ what: 'plant', name: 'Fern', count: 2 })
  await no({ what: 'design', design: 'x', stages: 'a 1' })
  await work({ what: 'survey', soil: 'Clay', shade: 'Part shade', size: 30 }, sam)
  assert.equal(suits('Lavender', 'Clay', 'Part shade'), false)
  await no({ what: 'plant', name: 'Lavender', count: 2 })
  await work({ what: 'plant', name: 'Fern', count: 2 }, sam)
})
await test('design versions, changes, acceptance', async () => {
  await no({ what: 'design', design: 'x', stages: 'no price' }, 400)
  await work({ what: 'design', design: 'One', stages: 'Clearance 100\nPlanting 200' })
  await act({ accept: false, comment: 'More seating', version: 1 })
  await work({ what: 'design', design: 'Two', stages: 'Clearance 100\nSeat 300' })
  await refused(409, '/api/public/garden/' + token, 'POST', { accept: true, version: 1 }, out)
  const v = await act({ accept: true, version: 2 })
  assert.deepEqual([v.state, v.stages.length, v.care[0].jobs[0].plant], ['building', 2, 'Fern'])
  assert.equal(v.email, undefined)
})
await test('stages are paid only when finished', async () => {
  const [a, b] = (await mine()).stages
  await no({ what: 'paid', stage: a.id })
  for (const s of [a, b]) { await work({ what: 'stage', stage: s.id }, sam); await work({ what: 'paid', stage: s.id }) }
  assert.equal((await mine()).state, 'planted')
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('plants_that_suit', { soil: 'Sand', shade: 'Full sun' })).content[0].text; assert.ok(t.includes('Lavender') && !t.includes('Hosta')) })
await h.screens([['Building', 'Jo'], ['Admin', 'API keys'], ['Designing', 'Jo']], { start: '/?admin', publicPages: ['/?garden=' + token] })
await h.done()
