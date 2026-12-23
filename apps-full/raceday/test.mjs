import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, parseTime, clock } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let race, a, b, c
const office = () => ok('/api/office')
const view = (t) => ok('/api/public/entry/' + t, 'GET', null, out)
const enter = (name, extra = {}, status) => { const body = { race, name, email: name + '@example.test', born: 1990, sex: 'F', contact: 'x 1', ...extra }; return status ? refused(status, '/api/public/enter', 'POST', body, out) : ok('/api/public/enter', 'POST', body, out) }

await test('times are read and written', async () => {
  assert.equal(parseTime('42:10'), 2530)
  assert.equal(parseTime('1:02:03'), 3723)
  assert.equal(parseTime('12:99'), null)
  assert.equal(clock(3723), '1:02:03')
})
await test('numbers, early price, age and the waiting list', async () => {
  await ok('/api/races', 'POST', { name: 'R', km: 10, places: 2, date: '2027-04-10', start: '10:00', closes: '2027-04-07', early: 1000, early_until: '2027-03-10', price: 1500, min_age: 16 })
  race = (await office()).races[0].id
  await enter('kid', { born: 2015 }, 400)
  a = await enter('ann'); assert.equal(a.bib, 101)
  await enter('ann', {}, 409)
  time = new Date('2027-03-20T10:00:00')
  b = await enter('bea', { born: 1970 })
  c = await enter('cat')
  assert.equal(c.state, 'waiting')
  assert.deepEqual([(await view(a.token)).price, (await view(b.token)).price], [1000, 1500])
  await ok(`/api/public/entry/${a.token}/withdraw`, 'POST', {}, out)
  assert.equal((await view(c.token)).bib, 103)
})
await test('check-in needs payment; places by category', async () => {
  const e = (await office()).races[0].entries.find((x) => x.name === 'bea')
  await refused(409, `/api/entries/${e.id}/check`, 'POST', {})
  await ok(`/api/entries/${e.id}/paid`, 'POST', {})
  await ok(`/api/entries/${e.id}/check`, 'POST', {})
  await refused(409, `/api/races/${race}/finish`, 'POST', { bib: 102, time: '50:00' })
  time = new Date('2027-04-10T12:00:00')
  await ok(`/api/races/${race}/finish`, 'POST', { bib: 102, time: '50:00' })
  await ok(`/api/races/${race}/finish`, 'POST', { bib: 103, time: '45:00' })
  await refused(404, `/api/races/${race}/finish`, 'POST', { bib: 101, time: '40:00' })
  const r = (await office()).races[0].results
  assert.deepEqual(r.map((x) => [x.name, x.category, x.categoryPlace]), [['cat', 'F senior', 1], ['bea', 'F 50+', 1]])
  const pub = JSON.stringify(await ok('/api/public/races', 'GET', null, out))
  assert.ok(!pub.includes('example.test') && !pub.includes('x 1'))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('results', {})).content[0].text.includes('example.test')) })
await h.screens([['Races', 'R'], ['Settings', 'Webhooks'], ['Race desk', 'Results']], { publicPages: ['/?races', '/?entry=' + b.token] })
await h.done()
