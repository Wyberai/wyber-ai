import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let v
const get = () => ok('/api/videos/' + v)
const to = (stage, url) => ok(`/api/videos/${v}/stage`, 'POST', { stage, url })
const no = (status, stage, url) => refused(status, `/api/videos/${v}/stage`, 'POST', { stage, url })

await test('running time ignores directions', async () => {
  v = (await ok('/api/videos', 'POST', { title: 'V', interest: 4, effort: 2 })).id
  await ok('/api/videos/' + v, 'PATCH', { script: '[wide shot of room] ' + 'word '.repeat(150) })
  const x = await get()
  assert.equal(x.words, 150); assert.equal(x.seconds, 60); assert.equal(x.score, 2)
})
await test('each stage needs the one before', async () => {
  await no(409, 'filmed')
  await to('scripted')
  await ok(`/api/videos/${v}/shots`, 'POST', { what: 'Intro', kind: 'A-roll' })
  await no(409, 'filmed')
  await ok('/api/shots/' + (await get()).shotList[0].id, 'POST', { done: true })
  await to('filmed'); await to('edited')
})
await test('publishing needs the checklist and a link', async () => {
  await no(409, 'published', 'https://example.test/v')
  for (const c of (await get()).checklist) await ok(`/api/videos/${v}/check`, 'POST', { item: c.item, done: true })
  await no(400, 'published', 'javascript:1')
  await refused(409, `/api/videos/${v}/stats`, 'POST', { views: 1, watch: 1, earned: 1 })
  await to('published', 'https://example.test/v')
  assert.equal((await get()).publish, '2027-03-01')
  await no(409, 'edited')
  await ok(`/api/videos/${v}/stats`, 'POST', { views: 10, watch: 50, earned: 100 })
})
await test('the schedule shows gaps', async () => {
  const c = await ok('/api/cadence')
  assert.equal(c[0].short, 0); assert.equal(c[1].short, 1)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('videos', {})).isError) })
await h.screens([['Schedule', 'Week of'], ['Results', 'in total'], ['Settings', 'Webhooks'], ['Pipeline', 'New idea']])
await h.done()
