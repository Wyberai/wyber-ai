import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, addMonths } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let p, r, token
const at = (d) => { time = new Date(d + 'T09:00:00') }
const work = () => ok('/api/worklist')
const post = (what, body) => ok(`/api/recalls/${r}/${what}`, 'POST', body ?? {})
const no = (status, what, body) => refused(status, `/api/recalls/${r}/${what}`, 'POST', body ?? {})
const try_ = () => post('attempt', { how: 'call', outcome: 'no answer' })

await test('a recall appears ahead of its due date', async () => {
  assert.equal(addMonths('2026-08-31', 6), '2027-02-28')
  await refused(400, '/api/people-list', 'POST', { name: 'No contact' })
  p = (await ok('/api/people-list', 'POST', { name: 'Pat', email: 'p@example.test', service: 'checkup', lastVisit: '2026-09-10' })).id
  assert.equal((await work()).list.length, 1)
  r = (await work()).list[0].id; token = (await work()).list[0].token
})
await test('attempts wait between tries and then lapse', async () => {
  await try_()
  assert.equal((await work()).list.length, 0)
  at('2027-03-08'); assert.equal((await work()).list.length, 1)
  await try_(); at('2027-03-15'); await try_()
  assert.equal((await work()).summary.lapsed, 1)
  await no(409, 'attempt', { how: 'call', outcome: 'spoke' })
})
await test('booking, attending and the next recall', async () => {
  await no(400, 'book', { date: '2027-01-01' })
  await ok('/api/public/me/' + token, 'POST', { recall: r, date: '2027-03-20' }, out)
  await no(409, 'attended')
  at('2027-03-20'); await post('attended')
  const me = await ok('/api/public/me/' + token, 'GET', null, out)
  assert.deepEqual(me.recalls.map((x) => x.due), ['2027-09-20'])
})
await test('withdrawing consent stops contact', async () => {
  at('2027-09-10')
  r = (await work()).list[0].id
  await ok('/api/public/me/' + token, 'POST', { stop: true }, out)
  assert.equal((await work()).list.length, 0)
  await no(409, 'attempt', { how: 'email', outcome: 'spoke' })
  assert.equal((await ok('/api/people-list'))[0].consent, 0)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('call_list', {})).content[0].text.includes('@')) })
await ok(`/api/people-list/${p}/consent`, 'POST', { consent: true })
await h.screens([['People', 'Pat'], ['Settings', 'Webhooks'], ['Call list', 'Pat']], { publicPages: ['/?me=' + token] })
await h.done()
