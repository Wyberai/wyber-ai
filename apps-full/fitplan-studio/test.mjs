import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, QUESTIONS } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let c, token, p
const no = QUESTIONS.map(() => false), yes = QUESTIONS.map((_, i) => i === 0)
const days = [{ name: 'A', exercises: [{ name: 'Squat', sets: 2, reps: 5 }] }]
const me = (body, status) => (status ? refused(status, '/api/public/me/' + token, 'POST', body, out) : ok('/api/public/me/' + token, 'POST', body, out))
const studio = async () => (await ok('/api/studio')).clients[0]
const log = (kg, day = 0) => ({ programme: p, day, effort: 6, sets: [{ exercise: 'Squat', kg, reps: 5 }] })

await test('no programme before the health screen', async () => {
  c = (await ok('/api/clients', 'POST', { name: 'C', email: 'c@example.test' })).id
  token = (await studio()).token
  await refused(409, '/api/programmes', 'POST', { client: c, name: 'P', weeks: 4, days })
  await me({ answers: [true] }, 400)
})
await test('a flag needs clearance first', async () => {
  await me({ answers: yes })
  await refused(409, '/api/programmes', 'POST', { client: c, name: 'P', weeks: 4, days })
  await ok(`/api/clients/${c}/clearance`, 'POST', { from: 'GP letter' })
  p = (await ok('/api/programmes', 'POST', { client: c, name: 'P', weeks: 4, days })).id
  await ok(`/api/programmes/${p}/start`, 'POST', {})
})
await test('sessions logged once a day, progress tracked', async () => {
  await me(log(40)); await me(log(40), 409)
  await me({ ...log(40), sets: [{ exercise: 'Other', kg: 1, reps: 1 }], day: 0 }, 409)
  time = new Date('2027-03-15T09:00:00')
  await me(log(55))
  const s = (await studio()).programme
  assert.equal(s.adherence, 67); assert.deepEqual(s.best.Squat, { first: 40, best: 55 })
})
await test('a new health flag pauses the programme', async () => {
  time = new Date('2027-03-16T09:00:00')
  await me({ answers: yes })
  await me(log(50), 409)
  assert.equal((await studio()).needsClearance, true)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('clients', {})).content[0].text.includes(token)) })
await h.screens([['Settings', 'Webhooks'], ['Clients', 'needs clearance']], { publicPages: ['/?me=' + token] })
await h.done()
