import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T07:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let n, token, a, b
const base = { reg: 'ab1', vehicle: 'Car', problem: 'Noise', owner: 'O', email: 'o@example.test', date: '2027-03-01', hour: 9, hours: 2 }
const post = (what, body) => ok(`/api/jobs/${n}/${what}`, 'POST', body ?? {})
const no = (status, what, body) => refused(status, `/api/jobs/${n}/${what}`, 'POST', body ?? {})
const job = () => ok('/api/jobs/' + n)

await test('each bay takes one job at a time', async () => {
  n = (await ok('/api/jobs', 'POST', base)).number
  assert.equal((await ok('/api/jobs', 'POST', { ...base, hour: 10 })).bay, 2)
  await ok('/api/jobs', 'POST', base)
  await refused(409, '/api/jobs', 'POST', { ...base, hour: 10, hours: 1 })
  assert.equal((await ok('/api/jobs', 'POST', { ...base, hour: 11 })).bay, 1)
  await refused(400, '/api/jobs', 'POST', { ...base, hour: 17 })
  token = (await job()).token
})
await test('the customer approves work line by line', async () => {
  await post('stage', { stage: 'on ramp', miles: 1000 })
  await post('lines', { what: 'Pads', parts: 5000, minutes: 60 })
  await post('lines', { what: 'Wipers', parts: 2000, minutes: 0 })
  ;[a, b] = (await job()).lines.map((l) => l.id)
  await no(409, 'stage', { stage: 'ready' })
  await refused(409, `/api/lines/${a}/done`, 'POST', {})
  await ok('/api/public/job/' + token, 'POST', { line: a, ok: true }, out)
  await ok('/api/public/job/' + token, 'POST', { line: b, ok: false }, out)
  await refused(409, '/api/public/job/' + token, 'POST', { line: a, ok: false }, out)
  assert.equal((await job()).total, 13000)
})
await test('ready only when approved work is done; keys only when paid', async () => {
  await no(409, 'stage', { stage: 'ready' })
  await ok(`/api/lines/${a}/done`, 'POST', {})
  await post('stage', { stage: 'ready' })
  await no(409, 'collect', { paid: 100 })
  await post('collect', { paid: 13000 })
  assert.equal((await ok('/api/history/AB1')).length >= 1, true)
})
await test('public booking tells nothing about others', async () => {
  const r = await ok('/api/public/book', 'POST', { ...base, hour: 14, hours: 9 }, out)
  assert.equal((await ok('/api/public/job/' + r.token, 'GET', null, out)).lines.length, 0)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('vehicle_history', { reg: 'ab1' })).content[0].text.includes(token)) })
await h.screens([['Settings', 'Webhooks'], ['Bays', 'AB1']], { publicPages: ['/?book', '/?job=' + token] })
await h.done()
