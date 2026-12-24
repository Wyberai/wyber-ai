import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T17:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let K, L, J, mia, leo
const out = { cookie: '' }
const house = () => ok('/api/house')
const as = (token, body) => ok('/api/public/kid/' + token, 'POST', body, out)

await test('jobs on the board', async () => {
  await ok('/api/kids', 'POST', { name: 'Mia' }); await ok('/api/kids', 'POST', { name: 'Leo' })
  for (const what of ['Cat', 'Car', 'Bins', 'Table']) await ok('/api/jobs', 'POST', { what, pays: 200, repeat: what === 'Cat' ? 1 : 0 })
  const d = await house()
  ;[{ id: L, token: leo }, { id: K, token: mia }] = d.kids
  J = d.jobs[0].id
})
await test('one child per job, three at most', async () => {
  await as(mia, { what: 'claim', job: J })
  await refused(409, '/api/public/kid/' + leo, 'POST', { what: 'claim', job: J }, out)
  await refused(409, '/api/public/kid/' + leo, 'POST', { what: 'done', job: J }, out)
  const d = await house()
  for (const j of d.jobs.slice(1, 3)) await as(mia, { what: 'claim', job: j.id })
  await refused(409, '/api/public/kid/' + mia, 'POST', { what: 'claim', job: d.jobs[3].id }, out)
})
await test('paid only when approved; repeats return later', async () => {
  await refused(409, `/api/jobs/${J}/approve`, 'POST', { ok: true })
  await as(mia, { what: 'done', job: J })
  await ok(`/api/jobs/${J}/approve`, 'POST', { ok: false, why: 'Bowl still empty' })
  assert.equal((await house()).kids.find((k) => k.id === K).balance, 0)
  await as(mia, { what: 'done', job: J })
  await ok(`/api/jobs/${J}/approve`, 'POST', { ok: true })
  await refused(409, `/api/jobs/${J}/approve`, 'POST', { ok: true })
  await refused(409, '/api/jobs/' + J, 'DELETE')
  let d = await house()
  assert.equal(d.kids.find((k) => k.id === K).balance, 200)
  assert.equal(d.jobs.filter((j) => j.what === 'Cat').length, 1)
  time = new Date('2027-03-11T17:00:00')
  d = await house()
  assert.equal(d.jobs.filter((j) => j.what === 'Cat' && j.stage === 'open').length, 1)
})
await test('balances cannot go below nothing', async () => {
  await refused(409, `/api/kids/${K}/money`, 'POST', { amount: -500, what: 'x' })
  await ok(`/api/kids/${K}/money`, 'POST', { amount: -150, what: 'Cashed out' })
  const v = await as(mia, { what: 'goal', goal: 'Kite', amount: 1000 })
  assert.deepEqual([v.balance, v.goal, JSON.stringify(v).includes(leo), (await as(leo, { what: 'goal' })).balance], [50, 'Kite', false, 0])
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('balances', {})).content[0].text.includes('Mia')) })
await h.screens([['Kids', 'Add a child'], ['Me⚙', 'home screen'], ['Jobs', 'New job']], { publicPages: ['/?kid=' + mia] })
await h.done()
