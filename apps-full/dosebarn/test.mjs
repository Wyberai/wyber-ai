import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T07:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let A, M
const barn = () => ok('/api/barn')

await test('tags, medicines and a course', async () => {
  await ok('/api/animals', 'POST', { tag: 'uk1', kind: 'Cow' })
  await refused(409, '/api/animals', 'POST', { tag: 'UK1', kind: 'Cow' })
  await ok('/api/medicines', 'POST', { name: 'Pen', meat_days: 10, milk_days: 3 })
  const d = await barn()
  A = d.animals[0].id; M = d.medicines[0].id
  assert.equal((await ok('/api/courses', 'POST', { medicine: M, animals: [A], doses: 2, every: 2, reason: 'Foot' })).booked, 2)
})
await test('given, then recorded, then fixed', async () => {
  const x = (await barn()).due[0]
  await ok(`/api/doses/${x.id}/give`, 'POST', {})
  assert.equal((await barn()).given[0].stage, 'given')
  await ok(`/api/doses/${x.id}/give`, 'POST', { amount: '5 ml', batch: 'Z1' })
  const g = (await barn()).given[0]
  assert.deepEqual([g.stage, g.meat_clear, g.milk_clear, g.given], ['recorded', '2027-03-20', '2027-03-13', '2027-03-10'])
  await refused(409, `/api/doses/${x.id}/give`, 'POST', { amount: '9', batch: '9' })
  await refused(409, `/api/doses/${x.id}`, 'DELETE')
})
await test('withdrawal blocks leaving the farm', async () => {
  await refused(409, `/api/animals/${A}/gone`, 'POST', {})
  time = new Date('2027-03-14T07:00:00')
  assert.deepEqual((await barn()).animals[0].hold, { meat: '2027-03-20', milk: null })
  assert.equal((await barn()).due[0].late, true)
  time = new Date('2027-03-21T07:00:00')
  assert.equal((await ok('/api/export')).rows.length, 2)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('doses_due', {})).content[0].text.includes('UK1')) })
await h.screens([['Herd', 'Book treatment'], ['Book', 'Download the medicine book'], ['Me⚙', 'home screen'], ['Due', 'UK1']])
await test('then it can go', async () => { await ok(`/api/animals/${A}/gone`, 'POST', {}); assert.deepEqual([(await barn()).animals.length, (await barn()).due.length], [0, 0]) })
await h.done()
