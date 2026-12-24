import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T12:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let A, B, C, token
const out = { cookie: '' }
const crew = () => ok('/api/crew')
const steps = (w, n, date) => ok(`/api/walkers/${w}/steps`, 'POST', { steps: n, date })

await test('walkers in teams, inside set dates', async () => {
  await ok('/api/dates', 'POST', { starts: '2027-03-01', ends: '2027-03-31' })
  for (const [name, team] of [['Ana', 'Big'], ['Bo', 'Big'], ['Cy', 'Solo']]) await ok('/api/walkers', 'POST', { name, team })
  await refused(409, '/api/walkers', 'POST', { name: 'Ana', team: 'x' })
  const w = (await crew()).walkers
  ;[A, B, C] = ['Ana', 'Bo', 'Cy'].map((n) => w.find((x) => x.name === n).id)
  token = w.find((x) => x.name === 'Ana').token
  await refused(400, `/api/walkers/${A}/steps`, 'POST', { steps: 10, date: '2027-03-11' })
  await refused(400, `/api/walkers/${A}/steps`, 'POST', { steps: 10, date: '2027-03-01' })
  await refused(409, `/api/walkers/${A}/steps`, 'POST', { steps: 10, date: '2027-02-28' })
})
await test('a day is replaced, not added; teams by average', async () => {
  await steps(A, 100); await steps(A, 10000); await steps(B, 2000); await steps(C, 9000); await steps(A, 4000, '2027-03-09')
  const d = await crew()
  assert.deepEqual([d.teams.map((t) => [t.name, t.average]), d.total, d.km], [[['Solo', 9000], ['Big', 8000]], 25000, 18.8])
  assert.equal(d.walkers[0].streak, 2)
})
await test('a walker’s own link', async () => {
  const v = await ok('/api/public/walker/' + token, 'POST', { steps: 11000 }, out)
  assert.deepEqual([v.total, v.todaySteps, JSON.stringify(v).includes('Bo"')], [15000, 11000, false])
  await refused(404, '/api/public/walker/nope', 'GET', null, out)
  assert.equal((await ok('/api/export')).rows.length, 5)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('standings', {})).content[0].text.includes('Solo')) })
await h.screens([['Crew', 'Challenge dates'], ['Me⚙', 'home screen'], ['Board', 'Ana']], { publicPages: ['/?walker=' + token] })
await h.done()
