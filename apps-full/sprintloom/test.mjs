import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let clock = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
let sprintId, made

await test('references count up per project', async () => {
  made = await ok('/api/issues', 'POST', { projectId: 'p1', title: 'New thing', points: 5 })
  assert.equal(made.ref, 'WEB-7')
  assert.equal((await ok('/api/issues', 'POST', { projectId: 'p1', title: 'Another' })).ref, 'WEB-8')
})
await test('bad input refused', async () => {
  for (const x of [{ title: '' }, { title: 'x', points: -1 }, { title: 'x', type: 'epic' }, { title: 'x', assignee: 'nobody' }]) await refused(400, '/api/issues', 'POST', { projectId: 'p1', ...x })
})
await test('backlog reorder', async () => {
  await ok('/api/issues/i5', 'PATCH', { above: 'i0' })
  assert.equal((await ok('/api/projects/p1/work')).issues[0].id, 'i5')
})
await test('an empty sprint cannot start', async () => {
  sprintId = (await ok('/api/sprints', 'POST', { projectId: 'p1', name: 'Sprint 1', finish: '2027-03-05' })).id
  await refused(409, `/api/sprints/${sprintId}/start`, 'POST', {})
})
await test('only one sprint runs', async () => {
  for (const i of ['i0', 'i1', 'i2']) await ok('/api/issues/' + i, 'PATCH', { sprintId })
  await ok(`/api/sprints/${sprintId}/start`, 'POST', {})
  const other = (await ok('/api/sprints', 'POST', { projectId: 'p1', name: 'Sprint 2' })).id
  await ok('/api/issues/i3', 'PATCH', { sprintId: other })
  await refused(409, `/api/sprints/${other}/start`, 'POST', {})
})
await test('work limit holds', async () => {
  await ok('/api/projects/p1', 'PATCH', { name: 'Customer website', wip: 2 })
  await ok('/api/issues/i0', 'PATCH', { status: 'doing' }); await ok('/api/issues/i1', 'PATCH', { status: 'doing' })
  await refused(409, '/api/issues/i2', 'PATCH', { status: 'doing' })
})
await test('burndown follows finished work', async () => {
  clock = new Date('2027-03-02T09:00:00')
  await ok('/api/issues/i0', 'PATCH', { status: 'done' })
  const b = await ok(`/api/sprints/${sprintId}/burndown`)
  assert.equal(b.length, 5); assert.equal(b[0].left, 10); assert.equal(b[1].left, 5); assert.equal(b[2].left, null)
})
await test('completing carries unfinished work back', async () => {
  assert.deepEqual(await ok(`/api/sprints/${sprintId}/complete`, 'POST', {}), { completed: 5, carried: 2 })
  const i = await ok('/api/issues/i1')
  assert.equal(i.sprintId, null); assert.equal(i.status, 'todo')
  await refused(409, '/api/issues/i1', 'PATCH', { sprintId })
})
await test('comments and my work', async () => {
  const me = (await ok('/api/me')).user.id
  await ok('/api/issues/WEB-2', 'PATCH', { assignee: me })
  await ok('/api/issues/i1/comments', 'POST', { body: 'Reproduced it' })
  assert.equal((await ok('/api/issues/i1')).comments[0].body, 'Reproduced it')
  assert.equal((await ok('/api/mine'))[0].ref, 'WEB-2')
})
await test('staff cannot manage projects or delete', async () => {
  const as = { cookie: await h.staff() }
  await refused(403, '/api/projects', 'POST', { name: 'x', key: 'XX' }, as)
  await refused(403, '/api/issues/i1', 'DELETE', null, as)
})
await test('MCP', async () => {
  const mcp = await h.mcp()
  assert.ok(!(await mcp('create_issue', { projectId: 'p1', title: 'From assistant' })).isError)
  assert.ok(!(await mcp('update_issue', { id: 'WEB-9', priority: 'urgent' })).isError)
})
await h.screens([['Backlog', 'Sprint 2'], ['My work', 'WEB-2'], ['Reports', 'Burndown'], ['Settings', 'Webhooks'], ['Board', 'In progress']], { extra: async ({ click, has, shot }) => { await click('WEB-1', 'button.issue').catch(() => click('WEB-2', 'button.issue')); await has('Comments'); await shot('sprintloom-issue') } })
await h.done()
