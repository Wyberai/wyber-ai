import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let A, B, ra, rb
const post = (extra, status) => { const body = { title: 'Shop', details: 'd', area: 'R', address: '1 Secret Road', poster: 'P', email: 'p@example.test', price: 1000, spend: 2000, by_time: '17:00', ...extra }; return status ? refused(status, '/api/public/post', 'POST', body, out) : ok('/api/public/post', 'POST', body, out) }
const join = async (n) => (await ok('/api/public/join', 'POST', { name: n, email: n + '@example.test', area: 'R' }, out)).token
const me = (t) => ok('/api/public/runner/' + t, 'GET', null, out)
const act = (t, body, status) => (status ? refused(status, '/api/public/runner/' + t, 'POST', body, out) : ok('/api/public/runner/' + t, 'POST', body, out))
const job = (t) => ok('/api/public/job/' + t, 'GET', null, out)
const approve = async (name) => ok(`/api/runners/${(await ok('/api/desk')).runners.find((r) => r.name === name).id}/approve`, 'POST', { on: true })

await test('post a job; the board hides the address', async () => {
  await post({ price: 100 }, 400)
  A = await post({}); B = await post({ title: 'Parcel', spend: 0 })
  const d = await ok('/api/public/board', 'GET', null, out)
  assert.equal(d.jobs.length, 2)
  assert.ok(!JSON.stringify(d).includes('Secret Road'))
})
await test('only approved runners, one job at a time', async () => {
  ra = await join('ann'); rb = await join('bob')
  assert.equal((await me(ra)).board.length, 0)
  const jid = (await ok('/api/public/board', 'GET', null, out)).jobs.find((j) => j.ref === A.ref).id
  await act(ra, { action: 'claim', job: jid }, 403)
  await approve('ann'); await approve('bob')
  await act(ra, { action: 'claim', job: jid })
  await act(rb, { action: 'claim', job: jid }, 409)
  await act(ra, { action: 'claim', job: (await me(ra)).board[0].id }, 409)
  assert.equal((await me(ra)).current[0].address, '1 Secret Road')
})
await test('the code closes it; then pay and rate', async () => {
  const j = (await me(ra)).current[0]
  await act(ra, { action: 'done', job: j.id, code: '0000' }, 403)
  await act(ra, { action: 'done', job: j.id, code: A.code, receipt: 2500 }, 400)
  const v = await act(ra, { action: 'done', job: j.id, code: A.code, receipt: 1500 })
  assert.equal(v.owed, 850 + 1500)
  await ok('/api/public/job/' + A.token, 'POST', { action: 'rate', stars: 5 }, out)
  assert.equal((await me(ra)).stars, 5)
})
await test('a stale claim returns to the board', async () => {
  const jid = (await me(rb)).board[0].id
  await act(rb, { action: 'claim', job: jid })
  time = new Date('2027-03-01T13:00:00')
  assert.deepEqual([(await job(B.token)).state, (await me(rb)).drops], ['open', 1])
})
await test('a problem holds the payment until settled', async () => {
  await ok('/api/public/job/' + A.token, 'POST', { action: 'problem', problem: 'wrong item' }, out)
  const j = (await ok('/api/desk')).jobs.find((x) => x.ref === A.ref)
  await refused(409, `/api/jobs/${j.id}/paid`, 'POST', {})
  await ok(`/api/jobs/${j.id}/resolve`, 'POST', {})
  await ok(`/api/jobs/${j.id}/paid`, 'POST', {})
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('open_jobs', {})).content[0].text; assert.ok(t.includes('Parcel') && !t.includes('Secret')) })
await h.screens([['Runners', 'Dropped'], ['Settings', 'Webhooks'], ['Jobs', 'Fees earned']], { publicPages: ['/?board', '/?job=' + B.token, '/?run=' + ra] })
await h.done()
