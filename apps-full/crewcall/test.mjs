import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let a, b, j, k, role, tokA, tokB
const job = (i) => ok('/api/jobs/' + i)
const holds = async () => (await job(j)).items[0].holds

await test('a job with a role and two people', async () => {
  await ok('/api/crew', 'POST', { name: 'Ann', email: 'a@example.test', trade: 'Camera', rate: 50000 })
  await ok('/api/crew', 'POST', { name: 'Bo', email: 'b@example.test', trade: 'Camera', rate: 30000 })
  const crew = await ok('/api/crew')
  ;[a, b] = ['Ann', 'Bo'].map((n) => crew.find((c) => c.name === n).id)
  ;[tokA, tokB] = ['Ann', 'Bo'].map((n) => crew.find((c) => c.name === n).token)
  const base = { client: 'C', location: 'Secret studio', callTime: '08:00', days: 2 }
  j = (await ok('/api/jobs', 'POST', { ...base, title: 'One', start: '2027-03-10', budget: 70000 })).id
  k = (await ok('/api/jobs', 'POST', { ...base, title: 'Two', start: '2027-03-11' })).id
  for (const x of [j, k]) await ok(`/api/jobs/${x}/roles`, 'POST', { trade: 'Camera', rate: 40000 })
  role = (await job(j)).items[0].id
})
await test('pencils queue; details stay hidden until confirmed', async () => {
  await ok(`/api/roles/${role}/pencil`, 'POST', { crewId: a })
  await ok(`/api/roles/${role}/pencil`, 'POST', { crewId: b })
  await refused(409, `/api/roles/${role}/pencil`, 'POST', { crewId: a })
  assert.deepEqual((await holds()).map((x) => x.name), ['Ann', 'Bo'])
  assert.ok(!JSON.stringify(await ok('/api/public/me/' + tokA, 'GET', null, out)).includes('Secret studio'))
})
await test('crew answer only their own holds', async () => {
  const [first, second] = await holds()
  await refused(404, '/api/public/me/' + tokB, 'POST', { hold: first.id, state: 'accepted' }, out)
  await ok('/api/public/me/' + tokA, 'POST', { hold: first.id, state: 'accepted' }, out)
  await refused(400, '/api/public/me/' + tokA, 'POST', { hold: first.id, state: 'confirmed' }, out)
  await ok('/api/holds/' + first.id, 'POST', { state: 'confirmed' })
  assert.equal((await holds())[1].state, 'released')
  await refused(409, '/api/holds/' + second.id, 'POST', { state: 'confirmed' })
  await refused(409, '/api/public/me/' + tokA, 'POST', { hold: first.id, state: 'declined' }, out)
  assert.ok(JSON.stringify(await ok('/api/public/me/' + tokA, 'GET', null, out)).includes('Secret studio'))
})
await test('confirmed days and away days block', async () => {
  const other = (await job(k)).items[0].id
  await refused(409, `/api/roles/${other}/pencil`, 'POST', { crewId: a })
  await ok('/api/public/me/' + tokB, 'POST', { away: '2027-03-12' }, out)
  await refused(409, `/api/roles/${other}/pencil`, 'POST', { crewId: b })
  await ok('/api/public/me/' + tokB, 'POST', { away: '2027-03-12', remove: true }, out)
  await ok(`/api/roles/${other}/pencil`, 'POST', { crewId: b })
})
await test('cost against budget uses the higher rate', async () => { const x = await job(j); assert.equal(x.cost, 100000); assert.ok(x.over) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('job', { jobId: j })).content[0].text.includes(tokA)) })
await h.screens([['Crew', 'Their page'], ['Settings', 'Webhooks'], ['Jobs', 'One']], { publicPages: ['/?me=' + tokA] })
await h.done()
