import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T06:00:00') })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
let urgent, hid
const shift = (o) => ok('/api/shift', 'GET', null, o)
const write = (priority, o) => ok('/api/notes', 'POST', { area: 'Plant', priority, title: priority, body: 'x' }, o)

await test('notes sort by priority and track who has read them', async () => {
  await write('for information'); urgent = (await write('urgent')).id
  const s = await shift(as)
  assert.deepEqual(s.notes.map((n) => n.priority), ['urgent', 'for information'])
  assert.equal(s.unread, 1)
})
await test('you cannot hand over with unread urgent notes', async () => {
  await refused(409, '/api/handovers', 'POST', { summary: 's' }, as)
  await ok('/api/handovers', 'POST', { summary: 'Quiet' })
  await refused(409, '/api/handovers', 'POST', { summary: 'again' })
  hid = (await shift()).handovers[0].id
})
await test('the incoming person must read what matters before accepting', async () => {
  await refused(403, `/api/handovers/${hid}/accept`, 'POST', {})
  await refused(409, `/api/handovers/${hid}/accept`, 'POST', {}, as)
  await ok(`/api/notes/${urgent}/ack`, 'POST', {}, as)
  await ok(`/api/handovers/${hid}/accept`, 'POST', {}, as)
  await refused(409, `/api/handovers/${hid}/accept`, 'POST', {}, as)
})
await test('closing needs an outcome and ends the note', async () => {
  await ok(`/api/notes/${urgent}/take`, 'POST', {}, as)
  await refused(400, `/api/notes/${urgent}/close`, 'POST', {})
  await ok(`/api/notes/${urgent}/close`, 'POST', { outcome: 'Fixed' })
  await refused(409, `/api/notes/${urgent}/comment`, 'POST', { body: 'late' })
  assert.equal((await ok('/api/history?q=urg'))[0].stage, 'closed')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.match((await mcp('last_handover', {})).content[0].text, /Quiet/) })
await h.screens([['History', 'Quiet'], ['Settings', 'Webhooks'], ['This shift', 'for information']])
await h.done()
