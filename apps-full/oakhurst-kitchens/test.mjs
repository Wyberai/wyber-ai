import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, estimate } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let S, token, sam, visits
const out = { cookie: '' }
const workshop = () => ok('/api/public/workshop', 'GET', null, out)
const ask = async (v, name) => (await ok('/api/public/projects', 'POST', { service: S, ...v, metres: 4, finish: 'Oak', name, email: 'c@example.test', phone: '1' }, out)).token
const diary = async () => (await ok('/api/diary')).projects
const mine = (t) => ok('/api/public/project/' + t, 'GET', null, out)

await test('estimate and visit slots', async () => {
  assert.deepEqual(estimate({ from_: 500000, per_metre: 100000 }, 4, 'Painted'), { low: 700000, high: 880000 })
  const w = await workshop()
  S = w.services[0].id; visits = w.visits
  assert.equal(visits[0].date, '2027-03-12')
  assert.ok(!visits.some((v) => v.date === '2027-03-14'))
  token = await ask(visits[0], 'A')
  await refused(409, '/api/public/projects', 'POST', { service: S, ...visits[0], metres: 4, finish: 'Oak', name: 'x', email: 'x@example.test', phone: '1' }, out)
  assert.ok(!(await workshop()).visits.some((v) => v.date === visits[0].date && v.slot === visits[0].slot))
})
await test('a fixed price in three parts; one fitting a week', async () => {
  const other = await ask(visits[1], 'B')
  sam = await h.staff()
  const [a, b] = await diary()
  await refused(403, `/api/projects/${a.id}/quote`, 'POST', { total: 100000 }, { cookie: sam })
  await ok(`/api/projects/${a.id}/quote`, 'POST', { total: 1000001 })
  await ok(`/api/projects/${b.id}/quote`, 'POST', { total: 500000 })
  let v = await mine(token)
  assert.deepEqual([v.stages.map((s) => s.amount), v.weeks.length, 'email' in v], [[300000, 600001, 100000], 8, false])
  const week = v.weeks[0]
  await ok(`/api/public/project/${token}/accept`, 'POST', { week }, out)
  const theirs = await mine(other)
  assert.ok(!theirs.weeks.includes(week) && !theirs.weeks.includes(v.weeks[1]))
  await refused(409, `/api/public/project/${other}/accept`, 'POST', { week }, out)
  await refused(409, `/api/projects/${a.id}/quote`, 'POST', { total: 100 })
})
await test('payments in order, then fitted', async () => {
  const a = (await diary()).find((p) => p.name === 'A')
  await refused(409, `/api/projects/${a.id}`, 'POST', { what: 'paid', stage: a.stages[1].id })
  await ok(`/api/projects/${a.id}`, 'POST', { what: 'paid', stage: a.stages[0].id }, { cookie: sam })
  await ok(`/api/projects/${a.id}`, 'POST', { what: 'note', note: 'Timber in' }, { cookie: sam })
  await ok(`/api/projects/${a.id}`, 'POST', { what: 'fitted' }, { cookie: sam })
  const v = await mine(token)
  assert.deepEqual([v.state, !!v.stages[0].paid, v.updates[0].note], ['fitted', true, 'Timber in'])
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('joinery_diary', {})).content[0].text.includes('unpaid')) })
await h.screens([['Workshop', 'Workshop diary'], ['Services', 'Utility room'], ['Admin', 'API keys'], ['Visits', 'Visits and quotes']], { start: '/?admin', publicPages: ['/?project=' + token] })
await h.done()
