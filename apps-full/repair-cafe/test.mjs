import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let S, token, t3
const post = (path, body, status) => (status ? refused(status, path, 'POST', body, out) : ok(path, 'POST', body, out))
const book = (email, extra, status) => post('/api/public/book', { session: S, category: 'Electrical', item: 'Kettle', fault: 'dead', name: 'N', email, ...extra }, status)
const hall = () => ok('/api/hall')
const view = (t) => ok('/api/public/repair/' + t, 'GET', null, out)

await test('slots come from the rota and skills', async () => {
  await ok('/api/sessions_', 'POST', { date: '2027-03-06', starts: '10:00', ends: '11:00', place: 'Hall' })
  await ok('/api/fixers', 'POST', { name: 'Ade', skills: ['Electrical'] })
  const d = await hall()
  S = d.current.id
  await book('a@example.test', {}, 409)
  await ok(`/api/sessions_/${S}/rota`, 'POST', { fixer: d.fixers[0].id, on: true })
  const a = await book('a@example.test', {})
  token = a.token
  assert.equal(a.time, '10:00')
  await book('b@example.test', { time: '10:00' }, 409)
  await book('b@example.test', {})
  await book('c@example.test', { category: 'Clothes' }, 409)
})
await test('full: wait, then move up', async () => {
  const c = await book('c@example.test', {})
  t3 = c.token
  assert.equal(c.state, 'waiting')
  await post(`/api/public/repair/${token}/cancel`, {})
  assert.deepEqual([(await view(t3)).state, (await view(t3)).time], ['booked', '10:00'])
})
await test('a repairer dropping out puts people back on the list', async () => {
  const f = (await hall()).fixers[0].id
  await ok(`/api/sessions_/${S}/rota`, 'POST', { fixer: f, on: false })
  assert.equal((await view(t3)).state, 'waiting')
  await ok(`/api/sessions_/${S}/rota`, 'POST', { fixer: f, on: true })
  assert.equal((await view(t3)).state, 'booked')
})
await test('outcomes add up', async () => {
  const [x, y] = (await hall()).current.repairs
  await refused(409, `/api/repairs/${x.id}/outcome`, 'POST', { outcome: 'fixed', grams: 900 })
  time = new Date('2027-03-06T11:00:00')
  await refused(400, `/api/repairs/${x.id}/outcome`, 'POST', { outcome: 'fixed' })
  await ok(`/api/repairs/${x.id}/outcome`, 'POST', { outcome: 'fixed', grams: 1200 })
  await ok(`/api/repairs/${y.id}/outcome`, 'POST', { outcome: 'could not fix' })
  assert.deepEqual((await hall()).impact, { fixed: 1, kilos: 1.2, rate: 50 })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('repair_impact', {})).content[0].text.includes('1.2')) })
await h.screens([['Sessions and repairers', 'New session'], ['Settings', 'Webhooks'], ['Hall', 'Who is coming to fix']], { publicPages: ['/?book', '/?repair=' + t3] })
await h.done()
