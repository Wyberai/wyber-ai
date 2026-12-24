import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T10:00:00') })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
let gid, sec
const stage = (body, opts) => ok(`/api/grants/${gid}/stage`, 'POST', body, opts)

await test('cannot submit with unfinished or long answers', async () => {
  gid = (await ok('/api/grants', 'POST', { funder: 'F', title: 'T', ask: 100000, deadline: '2027-04-01' })).id
  await refused(409, `/api/grants/${gid}/stage`, 'POST', { stage: 'submitted' })
  await ok(`/api/grants/${gid}/sections`, 'POST', { question: 'Why?', limitWords: 10 })
  sec = (await ok('/api/grants/' + gid)).sections[0].id
  await refused(400, '/api/sections/' + sec, 'PATCH', { answer: 'one two three four five six seven eight nine ten eleven', ready: true, version: 0 })
  await ok('/api/sections/' + sec, 'PATCH', { answer: 'Because it matters.', version: 0 })
  await refused(409, `/api/grants/${gid}/stage`, 'POST', { stage: 'submitted' })
})
await test('writers cannot overwrite each other', async () => {
  await refused(409, '/api/sections/' + sec, 'PATCH', { answer: 'stale', version: 0 }, as)
  await ok('/api/sections/' + sec, 'PATCH', { answer: 'Because children need it.', ready: true, version: 1 }, as)
  assert.equal((await ok('/api/grants/' + gid)).stage, 'writing')
})
await test('only the director submits and records awards', async () => {
  await refused(403, `/api/grants/${gid}/stage`, 'POST', { stage: 'submitted' }, as)
  await stage({ stage: 'submitted' })
  await refused(409, '/api/sections/' + sec, 'PATCH', { answer: 'late', version: 2 })
  await stage({ stage: 'awarded', award: 80000, ends: '2027-12-31' })
  const g = await ok('/api/grants/' + gid)
  assert.equal(g.award, 80000); assert.deepEqual(g.reports.map((r) => r.due), ['2027-08-01', '2028-01-30'])
})
await test('spend cannot exceed a budget line', async () => {
  await ok(`/api/grants/${gid}/budget`, 'POST', { name: 'Staff', amount: 50000 })
  const line = (await ok('/api/grants/' + gid)).budget[0].id
  const s = { lineId: line, amount: 30000, date: '2027-03-01', what: 'Tutor' }
  await ok('/api/spend', 'POST', s, as)
  await refused(409, '/api/spend', 'POST', s)
  await refused(400, '/api/spend', 'POST', { ...s, amount: 1, date: '2027-03-02' })
  assert.equal((await ok('/api/grants/' + gid)).spent, 30000)
})
await test('overview', async () => { const r = await ok('/api/report'); assert.equal(r.success, 100); assert.equal(r.due.length, 2) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('grants', {})).isError) })
await h.screens([['Overview', 'Interim report'], ['Standard answers', 'Who we are'], ['Settings', 'Webhooks'], ['Grants', 'F']])
await h.done()
