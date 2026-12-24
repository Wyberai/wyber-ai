import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let a, b, m, token
const meet = (date) => ok('/api/meetings', 'POST', { title: 'Weekly', date }).then((r) => r.id)
const act = (owner, due = '2027-03-05') => ok(`/api/meetings/${m}/actions`, 'POST', { what: 'Do', owner, due })
const stage = (n, to) => ok(`/api/actions/${n}/stage`, 'POST', { stage: to })

await test('an action needs one owner and a date', async () => {
  for (const n of ['a', 'b']) await ok('/api/team', 'POST', { name: n.toUpperCase(), email: n + '@example.test' })
  ;[a, b] = (await ok('/api/board')).people
  token = a.token
  m = await meet('2027-03-01')
  await refused(409, `/api/meetings/${m}/close`, 'POST', {})
  await refused(400, `/api/meetings/${m}/actions`, 'POST', { what: 'x', due: '2027-03-05' })
  await refused(400, `/api/meetings/${m}/actions`, 'POST', { what: 'x', owner: a.id, due: '2027-02-01' })
  await act(a.id); await act(b.id)
})
await test('accept before doing; dates move only with a reason', async () => {
  await refused(409, '/api/actions/1/stage', 'POST', { stage: 'done' })
  await stage(1, 'accepted')
  await refused(400, '/api/actions/1/move', 'POST', { due: '2027-03-09', reason: '' })
  await ok('/api/actions/1/move', 'POST', { due: '2027-03-09', reason: 'Waiting' })
  assert.equal((await ok('/api/board')).open.find((x) => x.n === 1).moved, 1)
})
await test('closed minutes are fixed; open actions carry over', async () => {
  await ok(`/api/meetings/${m}/close`, 'POST', {})
  await refused(409, `/api/meetings/${m}/actions`, 'POST', { what: 'late', owner: a.id, due: '2027-03-05' })
  time = new Date('2027-03-08T09:00:00')
  const next = await meet('2027-03-08')
  assert.equal((await ok('/api/meetings/' + next)).carried.length, 2)
})
await test('owners act only on their own, and lateness is counted', async () => {
  await refused(404, '/api/public/mine/' + token, 'POST', { n: 2, stage: 'accepted' }, out)
  await ok('/api/public/mine/' + token, 'POST', { n: 1, stage: 'done' }, out)
  const s = (await ok('/api/board')).score
  assert.equal(s[0].ontime, 1); assert.equal(s[1].late, 1)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('open_actions', {})).content[0].text.includes(token)) })
await h.screens([['Actions', 'Do'], ['Team', 'Their actions'], ['Settings', 'Webhooks'], ['Meetings', 'Weekly']], { publicPages: ['/?mine=' + token] })
await h.done()
