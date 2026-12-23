import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let t1, t2, j1, j2, sam, devi
const board = () => ok('/api/jobs')
const ask = (name, trade) => ok('/api/public/request', 'POST', { name, trade, what: 'leak', phone: '1', address: 'a', email: name + '@example.test' }, out)
const act = (jid, what, body, status) => (status ? refused(status, `/api/jobs/${jid}/${what}`, 'POST', body ?? {}) : ok(`/api/jobs/${jid}/${what}`, 'POST', body ?? {}))
const answer = (t, accept, status) => (status ? refused(status, '/api/public/job/' + t, 'POST', { accept }, out) : ok('/api/public/job/' + t, 'POST', { accept }, out))

await test('a quote must be accepted before booking', async () => {
  t1 = (await ask('a', 'plumbing')).token; t2 = (await ask('b', 'plumbing')).token
  const d = await board()
  sam = d.hands.find((x) => x.name === 'Sam').id; devi = d.hands.find((x) => x.name === 'Devi').id
  j1 = d.jobs.find((x) => x.name === 'a').id; j2 = d.jobs.find((x) => x.name === 'b').id
  await answer(t1, true, 409)
  await act(j1, 'quote', { amount: 10000, note: 'n' })
  await act(j1, 'book', { hand: sam, date: '2027-03-02', half: 'morning' }, 409)
  await answer(t1, true)
})
await test('the right trade, one job per half day', async () => {
  await act(j1, 'book', { hand: devi, date: '2027-03-02', half: 'morning' }, 409)
  await act(j1, 'book', { hand: sam, date: '2027-03-02', half: 'morning' })
  await act(j2, 'quote', { amount: 5000, note: 'n' }); await answer(t2, true)
  await act(j2, 'book', { hand: sam, date: '2027-03-02', half: 'morning' }, 409)
  await act(j2, 'book', { hand: sam, date: '2027-03-02', half: 'afternoon' })
})
await test('an old quote cannot be accepted', async () => {
  const t = (await ask('c', 'electrics')).token
  await act((await board()).jobs.find((x) => x.name === 'c').id, 'quote', { amount: 1, note: 'n' })
  time = new Date('2027-03-20T09:00:00')
  await answer(t, true, 409)
  time = new Date('2027-03-01T09:00:00')
})
await test('finished work invoices the quote plus parts', async () => {
  await act(j1, 'done', { hours: 2 }, 409)
  time = new Date('2027-03-02T17:00:00')
  await act(j1, 'done', { hours: 2, parts: 1500 })
  assert.equal((await ok('/api/public/job/' + t1, 'GET', null, out)).total, 11500)
  assert.equal((await ok('/api/numbers')).owed, 11500)
  await act(j1, 'paid'); await act(j1, 'paid', {}, 409)
  await act(j1, 'cancel', {}, 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('open_jobs', {})).content[0].text; assert.ok(!t.includes(t2) && !t.includes('example.test')) })
await h.screens([['Numbers', 'Owed to you'], ['Settings', 'Webhooks'], ['Jobs', 'In the diary']], { publicPages: ['/?ask', '/?job=' + t1] })
await h.done()
