import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T08:00:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let ann, bo, link
const round = () => ok('/api/round')
const person = (extra) => ({ name: 'Ann', address: '1 A St', stop: 1, phone: '1', days: [1, 2], diet: 'any', allergies: 'none', contact: 'Kid', contact_email: 'kid@example.test', price: 700, ...extra })
const view = () => ok('/api/public/family/' + link, 'GET', null, out)

await test('the dish fits diet and allergies, or says so', async () => {
  await ok('/api/clients', 'POST', person())
  await ok('/api/clients', 'POST', person({ name: 'Bo', stop: 2, diet: 'vegetarian', allergies: 'milk' }))
  const r = await round()
  ;[ann, bo] = r.round.map((c) => c.id)
  assert.equal(r.round[0].meal, 'Shepherd’s pie and greens')
  assert.equal(r.round[1].meal, null)
  await refused(409, `/api/drops/${bo}`, 'POST', { state: 'left safely' })
  link = (await ok('/api/clients')).clients[0].link
})
await test('a missed door is raised until someone follows it up', async () => {
  await ok(`/api/drops/${bo}`, 'POST', { state: 'no answer', note: 'curtains shut' })
  assert.equal((await round()).welfare.length, 1)
  await ok(`/api/welfare/${bo}`, 'POST', { date: '2027-03-01', outcome: 'at clinic' })
  assert.equal((await round()).welfare.length, 0)
  await refused(409, `/api/welfare/${bo}`, 'POST', { date: '2027-03-01', outcome: 'x' })
  assert.ok((await ok('/api/outbox')).length >= 1)
})
await test('family can skip before the cut-off', async () => {
  await ok('/api/public/family/' + link, 'POST', { date: '2027-03-02', skip: true }, out)
  time = new Date('2027-03-01T09:30:00')
  await refused(409, '/api/public/family/' + link, 'POST', { date: '2027-03-01', skip: true }, out)
  await ok(`/api/drops/${ann}`, 'POST', { state: 'eaten in' })
  assert.deepEqual((await view()).days.slice(0, 2).map((d) => [d.skipped, d.drop?.state ?? null]), [[false, 'eaten in'], [true, null]])
  time = new Date('2027-03-02T10:00:00')
  assert.ok(!(await round()).round.some((c) => c.id === ann))
})
await test('billing counts delivered meals only', async () => {
  assert.deepEqual((await ok('/api/statement?month=2027-03')).map((s) => [s.name, s.meals, s.total]), [['Ann', 1, 700], ['Bo', 0, 0]])
  assert.ok(!JSON.stringify(await ok('/api/public/menu', 'GET', null, out)).includes('example.test'))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('round_progress', {})).content[0].text.includes('Ann')) })
time = new Date('2027-03-08T10:00:00')
await h.screens([['People', 'This month'], ['Settings', 'Webhooks'], ['Round', '1 A St']], { publicPages: ['/?menu', '/?family=' + link] })
await h.done()
