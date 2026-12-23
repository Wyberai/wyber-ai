import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let clock = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
let token, number
const ask = { name: 'Pat', email: 'pat@example.test', subject: 'Cannot sign in', message: 'Help please', priority: 'urgent' }

await test('customer opens a ticket but cannot set priority', async () => {
  const r = await ok('/api/public/tickets', 'POST', ask, { cookie: '' })
  token = r.token; number = r.number
  const t = await ok('/api/tickets/' + number)
  assert.equal(t.priority, 'normal'); assert.equal(t.firstDue - t.created, 8 * 36e5)
})
await test('priority moves the targets and lateness shows', async () => {
  await ok('/api/tickets/' + number, 'PATCH', { priority: 'urgent' })
  clock = new Date('2027-03-01T11:00:00')
  assert.equal((await ok('/api/tickets/' + number)).firstLate, true)
})
await test('private notes never reach the customer', async () => {
  await ok(`/api/tickets/${number}/reply`, 'POST', { body: 'SECRET internal', note: true })
  await ok(`/api/tickets/${number}/reply`, 'POST', { body: 'Try resetting it' })
  const seen = await ok('/api/public/tickets/' + token, 'GET', null, { cookie: '' })
  assert.ok(!JSON.stringify(seen).includes('SECRET')); assert.equal(seen.status, 'waiting'); assert.equal(seen.messages.length, 2)
})
await test('cannot rate before solved; reply reopens', async () => {
  await refused(409, '/api/public/tickets/' + token, 'POST', { rating: 5 }, { cookie: '' })
  await ok(`/api/tickets/${number}/reply`, 'POST', { body: 'Fixed', status: 'solved' })
  await ok('/api/public/tickets/' + token, 'POST', { body: 'Still broken' }, { cookie: '' })
  assert.equal((await ok('/api/tickets/' + number)).status, 'open')
  await ok('/api/tickets/' + number, 'PATCH', { status: 'solved' })
  await ok('/api/public/tickets/' + token, 'POST', { rating: 4 }, { cookie: '' })
})
await test('closed is final', async () => {
  await ok('/api/tickets/' + number, 'PATCH', { status: 'closed' })
  await refused(409, `/api/tickets/${number}/reply`, 'POST', { body: 'x' })
  await refused(409, '/api/public/tickets/' + token, 'POST', { body: 'x' }, { cookie: '' })
})
await test('drafts are hidden from the help page', async () => {
  await ok('/api/articles', 'POST', { title: 'Hidden draft', body: 'soon', published: false })
  const help = await ok('/api/public/help', 'GET', null, { cookie: '' })
  assert.equal(help.articles.length, 2)
  assert.equal((await ok('/api/public/help?q=billing', 'GET', null, { cookie: '' })).articles.length, 1)
})
await test('report', async () => {
  const r = await ok('/api/report')
  assert.equal(r.rating, 4); assert.equal(r.solved, 1); assert.equal(r.onTime, 0)
})
await test('staff rights', async () => {
  const as = { cookie: await h.staff() }
  await ok('/api/tickets', 'GET', null, as)
  await refused(403, '/api/outbox', 'GET', null, as)
  await refused(403, '/api/articles/a1', 'DELETE', null, as)
  await refused(401, '/api/tickets', 'GET', null, { cookie: '' })
})
await test('MCP never exposes the tracking token', async () => {
  const mcp = await h.mcp()
  const r = await mcp('read_ticket', { number })
  assert.ok(!r.content[0].text.includes(token))
})
await ok('/api/public/tickets', 'POST', { ...ask, subject: 'Invoice question' }, { cookie: '' })
await h.screens([['Articles and replies', 'Resetting your password'], ['Reports', 'Hours to first reply'], ['Settings', 'Webhooks'], ['Tickets', 'Invoice question']], { publicPages: ['/?help', '/?ticket=' + token], extra: async ({ click, has, shot }) => { await click('2', 'td'); await has('Private note'); await shot('deskwise-ticket') } })
await h.done()
