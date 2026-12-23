import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T20:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let C, token
const overview = (cookie) => ok('/api/overview', 'GET', null, cookie ? { cookie } : {})
const add = (mood, tags = [], note = '') => ok('/api/checkins', 'POST', { mood, energy: 3, tags, note })

await test('check in, within limits', async () => {
  await refused(400, '/api/checkins', 'POST', { mood: 9, energy: 3 })
  await add(5, ['outdoors', 'nonsense'], 'private words')
  const d = await overview()
  assert.deepEqual([d.entries[0].tags, d.entries[0].stage], [['outdoors'], 'fresh'])
  C = d.entries[0].id
})
await test('patterns need enough of both', async () => {
  await add(4, ['outdoors'])
  assert.equal((await overview()).patterns.length, 0)
  await add(4, ['outdoors']); for (let i = 0; i < 3; i++) await add(2, ['screens'])
  const p = (await overview()).patterns.find((x) => x.tag === 'outdoors')
  assert.deepEqual([p.with, p.without, p.difference], [4.3, 2, 2.3])
})
await test('reflect, share and take it back', async () => {
  await ok(`/api/checkins/${C}/reflect`, 'POST', { reflection: 'fresh air helps' })
  token = (await ok(`/api/checkins/${C}/share`, 'POST', { on: true })).share
  const s = await ok('/api/public/shared/' + token, 'GET', null, { cookie: '' })
  assert.equal(s.note, 'private words')
  assert.equal(s.reflection, undefined)
  await ok(`/api/checkins/${C}/share`, 'POST', { on: false })
  await refused(404, '/api/public/shared/' + token, 'GET', null, { cookie: '' })
})
await test('five low days shows a gentle note', async () => {
  for (let d = 11; d <= 15; d++) { time = new Date(`2027-03-${d}T20:00:00`); await add(1) }
  assert.equal((await overview()).lowRun, true)
})
await test('others see nothing of yours', async () => { const sam = await h.staff(); assert.equal((await overview(sam)).entries.length, 0); await refused(404, `/api/checkins/${C}`, 'DELETE', null, { cookie: sam }) })
await test('MCP never carries notes', async () => { const mcp = await h.mcp(); for (const t of ['mood_patterns', 'mood_days']) assert.ok(!(await mcp(t, {})).content[0].text.includes('private')) })
token = (await ok(`/api/checkins/${C}/share`, 'POST', { on: true })).share
await h.screens([['History', 'private words'], ['Patterns', 'Last four weeks'], ['Me', 'home screen'], ['Check in', 'How are you']], { publicPages: ['/?shared=' + token] })
await h.done()
