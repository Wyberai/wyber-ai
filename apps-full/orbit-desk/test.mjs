import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const out = { cookie: '' }
let l, p1, p2
const desk = () => ok('/api/desk')
const lic = async () => (await desk()).licences[0]
const assign = (p, status) => (status ? refused(status, `/api/licences/${l}/assign`, 'POST', { person: p.id }) : ok(`/api/licences/${l}/assign`, 'POST', { person: p.id }))

await test('seat limits hold', async () => {
  for (const n of ['Ann', 'Bo']) await ok('/api/team', 'POST', { name: n, email: n + '@example.test' })
  ;[p1, p2] = (await desk()).people
  await refused(403, '/api/licences', 'POST', { name: 'S' }, as)
  await ok('/api/licences', 'POST', { name: 'S', vendor: 'V', seats: 1, cost: 1000, renews: '2027-04-15', notice: 30 })
  l = (await lic()).id
  await assign(p1); await assign(p1, 409); await assign(p2, 409)
})
await test('requests are approved only while a seat is free', async () => {
  await ok('/api/public/me/' + p2.token, 'POST', { licence: l, why: 'Edits' }, out)
  await refused(409, '/api/public/me/' + p2.token, 'POST', { licence: l, why: 'again' }, out)
  const r = (await desk()).requests[0]
  await refused(409, '/api/requests/' + r.id, 'POST', { approve: true })
  assert.equal((await desk()).requests.length, 1)
  await ok(`/api/licences/${l}/release`, 'POST', { person: p1.id })
  await ok('/api/requests/' + r.id, 'POST', { approve: true })
})
await test('the notice date warns before renewal, and renewal moves it on', async () => {
  assert.equal((await lic()).status, 'assigned')
  time = new Date('2027-03-16T09:00:00')
  assert.equal((await lic()).status, 'renewing')
  await ok(`/api/licences/${l}/renew`, 'POST', {})
  const x = await lic()
  assert.deepEqual([x.renews, x.status], ['2028-04-15', 'assigned'])
})
await test('a leaver frees seats and their kit is chased', async () => {
  await ok('/api/assets', 'POST', { tag: 'lt-1', kind: 'Laptop' })
  await ok('/api/assets/LT-1', 'POST', { action: 'give', person: p2.id })
  await refused(409, '/api/assets/LT-1', 'POST', { action: 'retire', condition: 'x' })
  const r = await ok(`/api/team/${p2.id}/leave`, 'POST', {})
  assert.equal(r.freed, 1)
  assert.equal((await desk()).collect.length, 1)
  await refused(404, '/api/public/me/' + p2.token, 'GET', null, out)
  await ok('/api/assets/LT-1', 'POST', { action: 'take', condition: 'Good' })
  assert.equal((await desk()).collect.length, 0)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('licences', {})).content[0].text.includes(p1.token)) })
await h.screens([['Equipment', 'LT-1'], ['People', 'Ann'], ['Settings', 'Webhooks'], ['Licences', 'renews']], { publicPages: ['/?me=' + p1.token] })
await h.done()
